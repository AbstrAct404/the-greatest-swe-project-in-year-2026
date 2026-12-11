"""
This is the file containing all of the endpoints for our flask app.
The endpoint called `endpoints` will return all available endpoints.
"""
from http import HTTPStatus
import os

from flask import Flask, request, send_from_directory
from flask_restx import Resource, Api  # , fields  # Namespace
from flask_cors import CORS

import werkzeug.exceptions as wz

import data.db_connect as dbc
import parks.geocode as geo
import parks.query as pqry
from server.rate_limiter import limiter

DEFAULT_FRONTEND_ORIGINS = (
    'http://localhost:5173',
    'http://127.0.0.1:5173',
)
FRONTEND_DIST_DIR = os.path.abspath(os.path.join(
    os.path.dirname(__file__), '..', 'frontend', 'dist',
))


def _frontend_origins():
    configured_origins = os.getenv('FRONTEND_ORIGINS')
    if configured_origins is None:
        return list(DEFAULT_FRONTEND_ORIGINS)
    return [origin.strip() for origin in configured_origins.split(',')
            if origin.strip()]


app = Flask(__name__)
# Don't append "did you mean ..." route hints to our 404 messages.
app.config['RESTX_ERROR_404_HELP'] = False
limiter.init_app(app)
app.config['CORS_ORIGINS'] = _frontend_origins()
CORS(app, origins=app.config['CORS_ORIGINS'])

ENDPOINT_EP = '/endpoints'
ENDPOINT_RESP = 'Available endpoints'
HEALTH_EP = '/health'
STATUS = 'status'
DATABASE = 'database'
STATUS_OK = 'ok'
STATUS_DEGRADED = 'degraded'
DB_UP = 'up'
DB_DOWN = 'down'
PARKS_EP = '/parks'
PARK_EP = '/parks/<string:park_id>'
SEARCH_EP = '/parks/search'
NEAR_EP = '/parks/near'
AT_EP = '/parks/at'
GEOCODE_EP = '/geocode'
MESSAGE = 'Message'
UNEXPECTED_ERROR_MESSAGE = 'An unexpected error occurred.'
GEOCODE_UNAVAILABLE_MESSAGE = 'Address lookup is temporarily unavailable.'


@app.route('/')
def index():
    """Serve the production frontend entry point."""
    return send_from_directory(FRONTEND_DIST_DIR, 'index.html')


@app.route('/assets/<path:filename>')
def frontend_asset(filename):
    """Serve the production frontend's generated assets."""
    return send_from_directory(
        os.path.join(FRONTEND_DIST_DIR, 'assets'), filename,
    )


@app.route('/favicon.svg')
def favicon():
    """Serve the frontend favicon."""
    return send_from_directory(FRONTEND_DIST_DIR, 'favicon.svg')


api = Api(app, doc='/docs')


@api.errorhandler(Exception)
def handle_api_error(error):
    """Keep internal exception details out of API error responses."""
    if isinstance(error, wz.HTTPException):
        response = error.get_response()
        response.headers.pop('Content-Type', None)
        response.headers.pop('Content-Length', None)
        return ({'message': error.description}, error.code or
                HTTPStatus.INTERNAL_SERVER_ERROR, response.headers)
    if isinstance(error, geo.GeocodeUnavailable):
        return ({'message': GEOCODE_UNAVAILABLE_MESSAGE},
                HTTPStatus.SERVICE_UNAVAILABLE)
    return ({'message': UNEXPECTED_ERROR_MESSAGE},
            HTTPStatus.INTERNAL_SERVER_ERROR)


def _get_coordinates(args):
    """Parse required latitude and longitude query parameters."""
    if 'lat' not in args or 'lng' not in args:
        raise wz.BadRequest(
            description='Latitude and longitude are required.'
        )
    try:
        return float(args['lat']), float(args['lng'])
    except ValueError as error:
        raise wz.BadRequest(description=str(error)) from error


# Filters shared by the parks list, search and nearby parks:
FILTER_PARAMS = {
    'borough': {'description': 'Borough code: B, M, Q, R, or X.',
                'in': 'query', 'type': 'string'},
    'park_type': {'description': 'Park type.',
                  'in': 'query', 'type': 'string'},
    'min_acres': {'description': 'Minimum park size in acres.',
                  'in': 'query', 'type': 'number'},
}

# Filters and paging shared by the parks list and search:
LIST_PARAMS = {
    **FILTER_PARAMS,
    'page': {'description': 'Page number, starting at 1.',
             'in': 'query', 'type': 'integer'},
    'per_page': {'description': 'Results per page.',
                 'in': 'query', 'type': 'integer'},
}


def _get_filter_args(args) -> dict:
    """
    Parse the FILTER_PARAMS query parameters into keyword arguments.
    Raises ValueError if a number is malformed.
    """
    min_acres = args.get('min_acres')
    return {
        'borough': args.get('borough'),
        'park_type': args.get('park_type'),
        'min_acres': float(min_acres) if min_acres is not None else None,
    }


def _get_list_args(args) -> dict:
    """
    Parse the LIST_PARAMS query parameters into keyword arguments.
    Raises ValueError if a number is malformed.
    """
    page = args.get('page')
    per_page = args.get('per_page')
    return {
        **_get_filter_args(args),
        'page': int(page) if page is not None else pqry.DEFAULT_PAGE,
        'per_page': (int(per_page) if per_page is not None
                     else pqry.DEFAULT_PER_PAGE),
    }


@api.route(HEALTH_EP)
class Health(Resource):
    """
    Reports whether the API is running and can reach MongoDB, for the
    frontend, deploy checks and monitoring.
    """
    # Monitors poll this often, so it doesn't count toward the rate limit.
    decorators = [limiter.exempt]

    @api.response(HTTPStatus.OK.value, 'API and database are up')
    @api.response(HTTPStatus.SERVICE_UNAVAILABLE.value,
                  'API is up but the database is down')
    def get(self):
        """Return the API status and whether MongoDB is reachable."""
        if dbc.is_db_up():
            return {STATUS: STATUS_OK, DATABASE: DB_UP}
        return ({STATUS: STATUS_DEGRADED, DATABASE: DB_DOWN},
                HTTPStatus.SERVICE_UNAVAILABLE)


@api.route(ENDPOINT_EP)
class Endpoints(Resource):
    """
    This class will serve as live, fetchable documentation of what endpoints
    are available in the system.
    """
    def get(self):
        """
        The `get()` method will return a sorted list of available endpoints.
        """
        endpoints = sorted(rule.rule for rule in api.app.url_map.iter_rules())
        return {"Available endpoints": endpoints}


@api.route(PARKS_EP)
class Parks(Resource):
    """List parks with optional filters and pagination."""

    @api.doc(params={
        **LIST_PARAMS,
        'sort': {'description': 'Order: name (default), largest or '
                                'smallest.',
                 'in': 'query', 'type': 'string',
                 'enum': sorted(pqry.SORTS)},
    })
    @api.response(HTTPStatus.OK.value, 'Success')
    @api.response(HTTPStatus.BAD_REQUEST.value, 'Invalid query parameter')
    def get(self):
        """Return a page of parks with optional filters and pagination."""
        try:
            parks = pqry.get_parks(
                **_get_list_args(request.args),
                sort=request.args.get('sort', pqry.DEFAULT_SORT),
            )
        except ValueError as error:
            raise wz.BadRequest(description=str(error)) from error
        return parks


@api.route(SEARCH_EP)
class Search(Resource):
    """Search parks by text."""

    @api.doc(params={
        'text': {'description': 'Text to search for in park names.',
                 'in': 'query', 'required': True, 'type': 'string'},
        **LIST_PARAMS,
    })
    @api.response(HTTPStatus.OK.value, 'Success')
    @api.response(HTTPStatus.BAD_REQUEST.value, 'Invalid query parameter')
    def get(self):
        """
        Return a page of parks whose names match the search text, best
        matches first, with the same filters as the parks list.
        """
        try:
            parks = pqry.search(request.args.get('text'),
                                **_get_list_args(request.args))
        except ValueError as error:
            raise wz.BadRequest(description=str(error)) from error
        return parks


@api.route(NEAR_EP)
class Near(Resource):
    """Find parks near a geographic point."""

    @api.doc(params={
        'lat': {'description': 'Latitude in decimal degrees.',
                'in': 'query', 'required': True, 'type': 'number'},
        'lng': {'description': 'Longitude in decimal degrees.',
                'in': 'query', 'required': True, 'type': 'number'},
        'radius': {'description': 'Search radius in meters.',
                   'in': 'query', 'type': 'number'},
        'limit': {'description': f'Result limit (1–{pqry.MAX_NEAR_LIMIT}).',
                  'in': 'query', 'type': 'integer'},
        **FILTER_PARAMS,
    })
    @api.response(HTTPStatus.OK.value, 'Success')
    @api.response(HTTPStatus.BAD_REQUEST.value, 'Invalid query parameter')
    def get(self):
        """
        Return parks within a radius of the supplied coordinates, closest
        first, optionally filtered like the parks list.
        """
        lat, lng = _get_coordinates(request.args)
        try:
            radius = request.args.get('radius')
            limit = request.args.get('limit')
            parks = pqry.near(
                lat,
                lng,
                radius=float(radius) if radius is not None
                else pqry.DEFAULT_RADIUS_M,
                limit=int(limit) if limit is not None else pqry.DEFAULT_LIMIT,
                **_get_filter_args(request.args),
            )
        except ValueError as error:
            raise wz.BadRequest(description=str(error)) from error
        return parks


@api.route(AT_EP)
class At(Resource):
    """Find parks containing a geographic point."""

    @api.doc(params={
        'lat': {'description': 'Latitude in decimal degrees.',
                'in': 'query', 'required': True, 'type': 'number'},
        'lng': {'description': 'Longitude in decimal degrees.',
                'in': 'query', 'required': True, 'type': 'number'},
    })
    @api.response(HTTPStatus.OK.value, 'Success')
    @api.response(HTTPStatus.BAD_REQUEST.value, 'Invalid query parameter')
    def get(self):
        """Return parks containing the supplied coordinates."""
        lat, lng = _get_coordinates(request.args)
        try:
            parks = pqry.at(lat, lng)
        except ValueError as error:
            raise wz.BadRequest(description=str(error)) from error
        return parks


@api.route(GEOCODE_EP)
class Geocode(Resource):
    """Look up the coordinates of an NYC address or place."""

    @api.doc(params={
        'address': {'description': 'NYC address or place name to look up.',
                    'in': 'query', 'required': True, 'type': 'string'},
    })
    @api.response(HTTPStatus.OK.value, 'Success')
    @api.response(HTTPStatus.BAD_REQUEST.value, 'Missing or invalid address')
    @api.response(HTTPStatus.NOT_FOUND.value, 'Address not found')
    @api.response(HTTPStatus.SERVICE_UNAVAILABLE.value,
                  'Address lookup unavailable')
    def get(self):
        """Return the lat, lng and full label of the best match."""
        try:
            return geo.geocode(request.args.get('address'))
        except geo.AddressNotFound as error:
            raise wz.NotFound(description=str(error)) from error
        except ValueError as error:
            raise wz.BadRequest(description=str(error)) from error


@api.route(PARK_EP)
class Park(Resource):
    """Retrieve one park by its identifier."""

    @api.response(HTTPStatus.OK.value, 'Success')
    @api.response(HTTPStatus.NOT_FOUND.value, 'Park not found')
    def get(self, park_id):
        """Return a park, including its boundary."""
        park = pqry.get_park(park_id)
        if park is None:
            raise wz.NotFound(f'Park {park_id} not found.')
        return park
