"""Use a shared pytest fixture to check the API's route directory."""
import pytest

import server.endpoints as ep


@pytest.fixture
def api_client():
    """Provide a fresh Flask client and close its context after each test."""
    with ep.app.test_client() as client:
        yield client


def test_endpoint_directory_lists_park_routes(api_client):
    response = api_client.get('/endpoints')

    assert response.status_code == 200
    routes = response.get_json()['Available endpoints']
    assert {
        '/parks', '/parks/<string:park_id>',
        '/parks/search', '/parks/near', '/parks/at',
    }.issubset(routes)


def test_endpoint_directory_is_sorted(api_client):
    response = api_client.get('/endpoints')

    assert response.status_code == 200
    routes = response.get_json()['Available endpoints']
    assert isinstance(routes, list)
    assert all(isinstance(route, str) for route in routes)
    assert routes == sorted(routes)


def test_root_serves_built_frontend_index(api_client, monkeypatch, tmp_path):
    index_file = tmp_path / 'index.html'
    index_file.write_text('<!doctype html><title>Built homepage</title>')
    monkeypatch.setattr(ep, 'FRONTEND_DIST_DIR', str(tmp_path))

    response = api_client.get('/')

    assert response.status_code == 200
    assert response.mimetype == 'text/html'
    assert response.get_data(as_text=True) == (
        '<!doctype html><title>Built homepage</title>'
    )


@pytest.mark.parametrize(
    'url, relative_path, content',
    [
        ('/assets/app.js', 'assets/app.js', 'compiled app'),
        ('/favicon.svg', 'favicon.svg', '<svg></svg>'),
    ],
)
def test_frontend_files_are_served(
        api_client, monkeypatch, tmp_path, url, relative_path, content):
    frontend_file = tmp_path / relative_path
    frontend_file.parent.mkdir(parents=True, exist_ok=True)
    frontend_file.write_text(content)
    monkeypatch.setattr(ep, 'FRONTEND_DIST_DIR', str(tmp_path))

    response = api_client.get(url)

    assert response.status_code == 200
    assert response.get_data(as_text=True) == content


def test_swagger_ui_is_available_at_docs(api_client):
    response = api_client.get('/docs')

    assert response.status_code == 200
    assert response.mimetype == 'text/html'


def test_swagger_documents_query_parameters(api_client):
    response = api_client.get('/swagger.json')

    assert response.status_code == 200
    paths = response.get_json()['paths']
    expected = {
        '/geocode': {'address': True},
        '/parks': {
            'borough': False, 'park_type': False, 'min_acres': False,
            'page': False, 'per_page': False,
        },
        '/parks/at': {'lat': True, 'lng': True},
        '/parks/near': {
            'lat': True, 'lng': True, 'radius': False, 'limit': False,
        },
        '/parks/search': {
            'text': True, 'borough': False, 'park_type': False,
            'min_acres': False, 'page': False, 'per_page': False,
        },
    }

    for path, parameters in expected.items():
        operation_parameters = paths[path]['get']['parameters']
        documented = {
            parameter['name']: parameter
            for parameter in operation_parameters
            if parameter['in'] == 'query'
        }
        for name, required in parameters.items():
            assert name in documented
            assert documented[name].get('required', False) is required
