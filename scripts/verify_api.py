import argparse
import json
from datetime import datetime
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import uuid4


def request(base_url, method, path, expected_status, payload=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json"} if data is not None else {}
    try:
        response = urlopen(Request(base_url + path, data=data, headers=headers, method=method), timeout=10)
    except HTTPError as error:
        response = error
    with response:
        body = response.read()
        if response.status != expected_status:
            raise AssertionError(f"{method} {path}: expected {expected_status}, got {response.status}: {body!r}")
        return json.loads(body) if body else None


def verify(base_url):
    root = "/api/products"
    prefix = f"verify-{uuid4().hex[:12]}"
    category = f"验收-{prefix}"
    payload = {"sku": f"{prefix}-A", "name": "测试水杯 100%_", "category": category, "price": "12.30", "stock": 4}
    created = []
    try:
        first = request(base_url, "POST", root, 201, payload)
        created.append(first["id"])
        first_url = f"{root}/{first['id']}"
        assert first["price"] == "12.30" and first["created_at"].endswith("Z")
        assert request(base_url, "GET", first_url, 200) == first

        second = request(base_url, "POST", root, 201, {**payload, "sku": f"{prefix}-B", "name": "测试杯垫"})
        created.append(second["id"])
        second_url = f"{root}/{second['id']}"
        query = urlencode({"search": prefix, "category": category, "page_size": 1})
        page = request(base_url, "GET", f"{root}?{query}", 200)
        assert page == {"items": [second], "total": 2, "page": 1, "page_size": 1}
        assert request(base_url, "GET", f"{root}?{query}&page=2", 200)["items"] == [first]
        assert request(base_url, "GET", f"{root}?{query}&page=3", 200)["items"] == []
        literal_search = urlencode({"search": "%_", "category": category})
        assert request(base_url, "GET", f"{root}?{literal_search}", 200)["items"] == [first]
        other_category = urlencode({"search": prefix, "category": f"{category}-missing"})
        assert request(base_url, "GET", f"{root}?{other_category}", 200)["total"] == 0

        updated = request(base_url, "PATCH", first_url, 200, {"stock": 9, "price": "13.50"})
        assert updated["stock"] == 9 and updated["price"] == "13.50"
        assert updated["name"] == first["name"] and updated["created_at"] == first["created_at"]
        assert datetime.fromisoformat(updated["updated_at"]) > datetime.fromisoformat(first["updated_at"])
        assert request(base_url, "PATCH", first_url, 200, {"stock": 9}) == updated
        request(base_url, "POST", root, 409, {**payload, "sku": first["sku"].upper()})
        request(base_url, "PATCH", second_url, 409, {"sku": first["sku"]})
        assert request(base_url, "GET", second_url, 200) == second
        for invalid in ({"stock": -1}, {"stock": True}, {"price": "0.001"}, {"price": "10000000000"}):
            request(base_url, "POST", root, 422, {**payload, **invalid})
        for invalid in ({}, {"name": None}, {"unknown": "value"}):
            request(base_url, "PATCH", first_url, 422, invalid)
        request(base_url, "GET", f"{root}?page=0", 422)
        request(base_url, "GET", f"{root}?page_size=101", 422)

        assert request(base_url, "DELETE", first_url, 204) is None
        created.remove(first["id"])
        request(base_url, "GET", first_url, 404)
        request(base_url, "PATCH", first_url, 404, {"stock": 0})
        request(base_url, "DELETE", first_url, 404)
    finally:
        for product_id in created:
            request(base_url, "DELETE", f"{root}/{product_id}", 204)
    print("Product API verification passed.")


def main():
    parser = argparse.ArgumentParser(description="Verify the running product API.")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--expect-unavailable", action="store_true")
    args = parser.parse_args()
    base_url = args.base_url.rstrip("/")
    if args.expect_unavailable:
        assert request(base_url, "GET", "/api/products", 503) == {"detail": "Database unavailable"}
        print("Database unavailability verification passed.")
    else:
        verify(base_url)


if __name__ == "__main__":
    main()
