from app.config import Settings
from app.database import transaction
from app.schemas import Product, ProductChanges, ProductCreate, ProductPage

PRODUCT_COLUMNS = "id, sku, name, category, price, stock, created_at, updated_at"
PRODUCT_BY_ID = f"SELECT {PRODUCT_COLUMNS} FROM products WHERE id = %s"
EDITABLE_COLUMNS = ("sku", "name", "category", "price", "stock")


def list_products(
    settings: Settings, search: str, category: str, page: int, page_size: int
) -> ProductPage:
    filters = []
    args = []
    if search.strip():
        # Escape SQL LIKE wildcards so search treats user input as literal text.
        escaped = search.strip().replace("!", "!!").replace("%", "!%").replace("_", "!_")
        filters.append("(name LIKE %s ESCAPE '!' OR sku LIKE %s ESCAPE '!')")
        args.extend((f"%{escaped}%", f"%{escaped}%"))
    if category.strip():
        filters.append("category = %s")
        args.append(category.strip())

    where = " WHERE " + " AND ".join(filters) if filters else ""
    offset = (page - 1) * page_size
    with transaction(settings) as cursor:
        cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        cursor.execute(f"SELECT COUNT(*) AS total FROM products{where}", args)
        total = cursor.fetchone()["total"]
        cursor.execute(
            f"SELECT {PRODUCT_COLUMNS} FROM products{where} ORDER BY id DESC LIMIT %s OFFSET %s",
            (*args, page_size, offset),
        )
        return ProductPage(items=cursor.fetchall(), total=total, page=page, page_size=page_size)


def get_product(settings: Settings, product_id: int) -> Product | None:
    with transaction(settings) as cursor:
        cursor.execute(PRODUCT_BY_ID, (product_id,))
        row = cursor.fetchone()
        return Product.model_validate(row) if row is not None else None


def create_product(settings: Settings, product: ProductCreate) -> Product:
    with transaction(settings) as cursor:
        cursor.execute(
            "INSERT INTO products (sku, name, category, price, stock) VALUES (%s, %s, %s, %s, %s)",
            tuple(getattr(product, column) for column in EDITABLE_COLUMNS),
        )
        cursor.execute(PRODUCT_BY_ID, (cursor.lastrowid,))
        return Product.model_validate(cursor.fetchone())


def update_product(settings: Settings, product_id: int, changes: ProductChanges) -> Product | None:
    columns = [column for column in EDITABLE_COLUMNS if column in changes]
    assignments = ", ".join(f"{column} = %s" for column in columns)
    values = tuple(changes[column] for column in columns)
    with transaction(settings) as cursor:
        # Lock the row so a concurrent delete cannot race with the update and readback.
        cursor.execute(f"{PRODUCT_BY_ID} FOR UPDATE", (product_id,))
        if cursor.fetchone() is None:
            return None
        cursor.execute(f"UPDATE products SET {assignments} WHERE id = %s", (*values, product_id))
        cursor.execute(PRODUCT_BY_ID, (product_id,))
        return Product.model_validate(cursor.fetchone())


def delete_product(settings: Settings, product_id: int) -> bool:
    with transaction(settings) as cursor:
        return cursor.execute("DELETE FROM products WHERE id = %s", (product_id,)) == 1
