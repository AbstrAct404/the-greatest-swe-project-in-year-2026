"""Tests for the NYC Parks data loader."""
import io
import json
from urllib.error import HTTPError
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import pytest
from shapely.geometry import shape

import parks.load as ld
import parks.query as qry
from parks.load import fetch_all_park_records, fetch_park_records

DEFAULT_LIMIT = 5
DEFAULT_OFFSET = 10


@patch("parks.load.urlopen")
def test_fetch_park_records(mock_urlopen):
    sample = [{
        "objectid": "1",
        "gispropnum": "M001",
        "signname": "Example Park",
        "borough": "M",
        "typecategory": "Neighborhood Park",
    }]
    mock_urlopen.return_value = io.BytesIO(
        json.dumps(sample).encode()
    )

    assert fetch_park_records(
        limit=DEFAULT_LIMIT, offset=DEFAULT_OFFSET
    ) == sample

    args, _ = mock_urlopen.call_args
    url = urlparse(args[0])
    assert url.scheme == "https"
    assert url.netloc == "data.cityofnewyork.us"
    assert url.path == "/resource/enfh-gkve.json"

    params = parse_qs(url.query)
    assert params["$limit"] == ["5"]
    assert params["$offset"] == ["10"]
    assert params["$order"] == ["objectid"]
    assert mock_urlopen.call_args.kwargs[
        "timeout"
    ] == ld.FETCH_TIMEOUT_SECONDS


@patch("parks.load.fetch_park_records")
def test_fetch_all_park_records(mock_fetch):
    mock_fetch.side_effect = [[{"objectid": "1"}], []]
    assert fetch_all_park_records() == [{"objectid": "1"}]
    assert mock_fetch.call_count == 2


@patch("parks.load.fetch_park_records")
def test_fetch_all_park_records_multiple_pages(mock_fetch):
    mock_fetch.side_effect = [
        [{"objectid": "1"}],
        [{"objectid": "2"}],
        [],
    ]

    assert fetch_all_park_records() == [
        {"objectid": "1"},
        {"objectid": "2"},
    ]
    assert [
        call.kwargs for call in mock_fetch.call_args_list
    ] == [
        {"limit": ld.DEFAULT_LIMIT, "offset": 0},
        {"limit": ld.DEFAULT_LIMIT, "offset": ld.DEFAULT_LIMIT},
        {"limit": ld.DEFAULT_LIMIT, "offset": 2 * ld.DEFAULT_LIMIT},
    ]


def test_fetch_all_park_records_raises_after_max_pages(monkeypatch):
    monkeypatch.setattr(ld, 'MAX_PAGES', 2)
    monkeypatch.setattr(ld, 'fetch_park_records', lambda **_: [{'id': 1}])

    with pytest.raises(
            RuntimeError, match='Maximum number of API pages exceeded'):
        fetch_all_park_records()


# A small square park, [lng, lat] order, in the API's raw field names.
SQUARE = [[[-74.00, 40.70], [-73.99, 40.70], [-73.99, 40.71],
           [-74.00, 40.71], [-74.00, 40.70]]]
# A "bowtie": its edges cross, so it is invalid and MongoDB rejects it.
BOWTIE = [[[-74.00, 40.70], [-73.99, 40.71], [-73.99, 40.70],
           [-74.00, 40.71], [-74.00, 40.70]]]


def raw_park(park_id='M999', coords=SQUARE, **changes):
    record = {
        ld.RAW_ID: park_id,
        ld.RAW_NAME: 'Test Park',
        ld.RAW_TYPE: 'Neighborhood Park',
        ld.RAW_BOROUGH: 'M',
        ld.RAW_ACRES: '0.351',
        ld.RAW_ADDRESS: '1 Test St',
        ld.RAW_ZIPCODE: '10001',
        ld.RAW_WATERFRONT: False,
        ld.RAW_RETIRED: False,
        ld.RAW_GEOMETRY: {'type': 'MultiPolygon', 'coordinates': [coords]},
    }
    record.update(changes)
    return record


@pytest.mark.parametrize('value, expected', [
    (True, True), (False, False), ('true', True), ('False', False),
    (None, False),
])
def test_to_bool(value, expected):
    assert ld.to_bool(value) is expected


@pytest.mark.parametrize('value, expected', [
    ('0.351', 0.351), ('840.01', 840.01), ('', None), (None, None),
    ('0', 0.0), (0, 0.0), (2.5, 2.5), (' 1.5 ', 1.5),
    ('NaN', None), ('Infinity', None), ('-Infinity', None),
    (float('nan'), None), (float('inf'), None),
    (float('-inf'), None), ('-2', None), (-2, None),
    (True, None), (False, None), (10 ** 400, None),
])
def test_to_acres(value, expected):
    assert ld.to_acres(value) == expected


def test_clean_park():
    park = ld.clean_park(raw_park())
    assert park[qry.ID] == 'M999'
    assert park[qry.NAME] == 'Test Park'
    assert park[qry.TYPE] == 'Neighborhood Park'
    assert park[qry.ACRES] == 0.351
    assert park[qry.WATERFRONT] is False
    assert park[qry.GEOMETRY]['type'] == 'MultiPolygon'
    assert ld.RAW_NAME not in park
    assert ld.RAW_GEOMETRY not in park


def test_clean_park_centroid_is_lng_lat():
    lng, lat = ld.clean_park(raw_park())[qry.CENTROID]['coordinates']
    assert lng == pytest.approx(-73.995)
    assert lat == pytest.approx(40.705)


def test_clean_park_fixes_invalid_shape():
    assert not shape({'type': 'Polygon', 'coordinates': BOWTIE}).is_valid
    park = ld.clean_park(raw_park(coords=BOWTIE))
    assert park is not None
    assert shape(park[qry.GEOMETRY]).is_valid


def test_clean_park_drops_retired():
    assert ld.clean_park(raw_park(retired=True)) is None


def test_clean_park_drops_missing_boundary():
    assert ld.clean_park(raw_park(multipolygon=None)) is None


def test_clean_park_drops_missing_id():
    assert ld.clean_park(raw_park(park_id=None)) is None


def test_clean_parks():
    records = [raw_park('M1'), raw_park('M2', retired=True), raw_park('M3')]
    assert [p[qry.ID] for p in ld.clean_parks(records)] == ['M1', 'M3']


def test_load_parks(empty_db):
    records = [raw_park('M1'), raw_park('M2', coords=BOWTIE),
               raw_park('M3', retired=True)]
    ret = ld.load_parks(records, db=empty_db)
    assert ret == {
        'fetched': 3,
        'loaded': 2,
        'skipped': 1,
        'changed': 2,
        'removed': 0,
    }
    assert qry.get_park('M2', db=empty_db) is not None
    # The loaded parks work with the geo queries:
    assert [p[qry.ID] for p in qry.at(40.705, -73.995, db=empty_db)]


@pytest.mark.parametrize('acres', ['NaN', 'Infinity', '-2', True])
def test_load_parks_preserves_park_with_invalid_acres(empty_db, acres):
    record = raw_park('M1', acres=acres)

    result = ld.load_parks([record], db=empty_db)

    assert result['loaded'] == 1
    assert result['skipped'] == 0
    park = qry.get_park('M1', db=empty_db)
    assert park[qry.ACRES] is None
    assert park[qry.NAME] == 'Test Park'
    assert park[qry.BOROUGH] == record[ld.RAW_BOROUGH]
    assert park[qry.GEOMETRY]['type'] == 'MultiPolygon'
    assert [p[qry.ID] for p in qry.at(40.705, -73.995, db=empty_db)] == ['M1']


def test_load_parks_removes_retired_and_missing_source_records(empty_db):
    ld.load_parks(
        [raw_park('M1'), raw_park('M2'), raw_park('M3')],
        db=empty_db,
    )

    ret = ld.load_parks(
        [raw_park('M1'), raw_park('M2', retired=True)],
        db=empty_db,
    )

    assert ret['removed'] == 2
    assert qry.get_park('M1', db=empty_db) is not None
    assert qry.get_park('M2', db=empty_db) is None
    assert qry.get_park('M3', db=empty_db) is None


def test_load_parks_keeps_record_with_bad_geometry(empty_db):
    ld.load_parks([raw_park('M1')], db=empty_db)

    ret = ld.load_parks(
        [raw_park('M1', multipolygon=None), raw_park('M2')],
        db=empty_db,
    )

    assert ret['removed'] == 0
    assert qry.get_park('M1', db=empty_db)[qry.NAME] == 'Test Park'


def test_load_parks_refuses_empty_snapshot_without_deleting(empty_db):
    ld.load_parks([raw_park('M1')], db=empty_db)

    with pytest.raises(RuntimeError, match='No park records fetched'):
        ld.load_parks([], db=empty_db)

    assert qry.get_park('M1', db=empty_db) is not None


def test_load_parks_refuses_snapshot_with_missing_id(empty_db):
    ld.load_parks([raw_park('M1')], db=empty_db)

    with pytest.raises(ValueError, match='missing its source ID'):
        ld.load_parks(
            [raw_park('M2'), raw_park(park_id=None)],
            db=empty_db,
        )

    assert qry.get_park('M1', db=empty_db) is not None
    assert qry.get_park('M2', db=empty_db) is None


@patch('parks.load.fetch_all_park_records')
def test_load_parks_fetch_failure_preserves_existing(mock_fetch, empty_db):
    ld.load_parks([raw_park('M1')], db=empty_db)
    mock_fetch.side_effect = RuntimeError('upstream request failed')

    with pytest.raises(RuntimeError, match='upstream request failed'):
        ld.load_parks(db=empty_db)

    assert qry.get_park('M1', db=empty_db) is not None


def test_load_parks_twice_does_not_duplicate(empty_db):
    ld.load_parks([raw_park('M1')], db=empty_db)
    ret = ld.load_parks([raw_park('M1', signname='New Name')], db=empty_db)
    assert ret['changed'] == 1
    assert qry.get_parks(db=empty_db)['total'] == 1
    assert qry.get_park('M1', db=empty_db)[qry.NAME] == 'New Name'


@patch("parks.load.fetch_all_park_records")
def test_load_parks_fetches_by_default(mock_fetch, empty_db):
    mock_fetch.return_value = [raw_park('M1')]
    assert ld.load_parks(db=empty_db)['loaded'] == 1
    mock_fetch.assert_called_once()


@patch('parks.load.time.sleep')
@patch('parks.load.urlopen')
def test_fetch_park_records_retries_timeout_and_service_error(
        mock_urlopen, mock_sleep):
    sample = [{'gispropnum': 'M001'}]
    mock_urlopen.side_effect = [
        TimeoutError('NYC Parks API timed out'),
        HTTPError('https://data.cityofnewyork.us/', 503,
                  'Service unavailable', None, io.BytesIO(b'')),
        io.BytesIO(json.dumps(sample).encode()),
    ]

    assert fetch_park_records() == sample

    assert mock_urlopen.call_count == 3
    assert [call.args[0] for call in mock_sleep.call_args_list] == [
        ld.FETCH_RETRY_DELAY_SECONDS,
        ld.FETCH_RETRY_DELAY_SECONDS * 2,
    ]
    assert all(
        call.kwargs['timeout'] == ld.FETCH_TIMEOUT_SECONDS
        for call in mock_urlopen.call_args_list
    )


@patch('parks.load.urlopen')
def test_fetch_park_records_does_not_retry_permanent_http_error(mock_urlopen):
    error = HTTPError(
        'https://data.cityofnewyork.us/', 404,
        'Not found', None, io.BytesIO(b''),
    )
    mock_urlopen.side_effect = error

    with pytest.raises(HTTPError) as exc:
        fetch_park_records()

    assert exc.value is error
    mock_urlopen.assert_called_once()


@patch('parks.load.MAX_PAGES', 3)
@patch('parks.load.fetch_park_records')
def test_fetch_all_park_records_page_limit(mock_fetch):
    mock_fetch.return_value = [{'objectid': '1'}]

    with pytest.raises(RuntimeError,
                       match='Maximum number of API pages exceeded'):
        fetch_all_park_records()

    assert [call.kwargs for call in mock_fetch.call_args_list] == [
        {'limit': ld.DEFAULT_LIMIT,
         'offset': ld.DEFAULT_OFFSET + page * ld.DEFAULT_LIMIT}
        for page in range(3)
    ]


def test_live_parks_api():
    """Optional smoke test against the real NYC Open Data service."""
    import os

    if os.environ.get('RUN_LIVE_API_TESTS') != '1':
        pytest.skip('Set RUN_LIVE_API_TESTS=1 to test the live NYC Parks API.')

    records = fetch_park_records(limit=1, offset=0)

    assert isinstance(records, list)
    assert len(records) == 1
    assert records[0].get('gispropnum')
