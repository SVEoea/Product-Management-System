import logging
from pathlib import Path as FilePath
from typing import Annotated

import pymysql
from fastapi import Depends, FastAPI, HTTPException, Path, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app import products
from app.config import Settings
from app.schemas import MAX_UNSIGNED_INT, ErrorResponse, Product, ProductCreate, ProductPage, ProductPatch

logger = logging.getLogger(__name__)
DATABASE_UNAVAILABLE_CODES = {1040, 1044, 1045, 1049, 1053, 2002, 2003, 2006, 2013, 2055}
UNAVAILABLE = {"model": ErrorResponse, "description": "Database unavailable"}
NOT_FOUND = {"model": ErrorResponse, "description": "Product not found"}
CONFLICT = {"model": ErrorResponse, "description": "Duplicate SKU"}
ProductID = Annotated[int, Path(ge=1, le=MAX_UNSIGNED_INT)]
STATIC_DIR = FilePath(__file__).resolve().parent / "static"

settings = Settings.from_environment()
app = FastAPI(title="商品管理系统 API", version="1.0.0", responses={503: UNAVAILABLE})
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)


def get_settings() -> Settings:
    return settings


DatabaseSettings = Annotated[Settings, Depends(get_settings)]


@app.exception_handler(pymysql.MySQLError)
async def handle_database_error(request: Request, error: pymysql.MySQLError) -> JSONResponse:
    code = error.args[0] if error.args else None
    if isinstance(error, pymysql.err.IntegrityError) and code == 1062:
        return JSONResponse(status_code=409, content={"detail": "SKU already exists"})
    if isinstance(error, pymysql.err.OperationalError) and code in DATABASE_UNAVAILABLE_CODES:
        logger.warning("MySQL unavailable (error %s)", code)
        return JSONResponse(status_code=503, content={"detail": "Database unavailable"})
    logger.error("MySQL error %s while serving %s", code, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Database operation failed"})


@app.get("/api/products", tags=["Products"])
def list_products(
    db: DatabaseSettings,
    search: Annotated[str, Query(max_length=160)] = "",
    category: Annotated[str, Query(max_length=80)] = "",
    page: Annotated[int, Query(ge=1, le=MAX_UNSIGNED_INT)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ProductPage:
    return products.list_products(db, search, category, page, page_size)


@app.post("/api/products", tags=["Products"], status_code=201, responses={409: CONFLICT})
def create_product(payload: ProductCreate, db: DatabaseSettings) -> Product:
    return products.create_product(db, payload)


@app.get("/api/products/{product_id}", tags=["Products"], responses={404: NOT_FOUND})
def get_product(product_id: ProductID, db: DatabaseSettings) -> Product:
    product = products.get_product(db, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


@app.patch("/api/products/{product_id}", tags=["Products"], responses={404: NOT_FOUND, 409: CONFLICT})
def update_product(product_id: ProductID, payload: ProductPatch, db: DatabaseSettings) -> Product:
    product = products.update_product(db, product_id, payload.root)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


@app.delete("/api/products/{product_id}", tags=["Products"], status_code=204, responses={404: NOT_FOUND})
def delete_product(product_id: ProductID, db: DatabaseSettings) -> Response:
    if not products.delete_product(db, product_id):
        raise HTTPException(status_code=404, detail="Product not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# 管理界面：挂载在所有 API 路由之后，/api、/docs 和 /openapi.json 仍优先匹配。
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="ui")
