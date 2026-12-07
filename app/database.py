from collections.abc import Iterator
from contextlib import contextmanager

import pymysql
from pymysql.cursors import DictCursor

from app.config import Settings


@contextmanager
def transaction(settings: Settings) -> Iterator[DictCursor]:
    with pymysql.connect(
        host=settings.mysql_host,
        port=settings.mysql_port,
        user=settings.mysql_user,
        password=settings.mysql_password,
        database=settings.mysql_database,
        charset="utf8mb4",
        cursorclass=DictCursor,
        init_command="SET time_zone = '+00:00'",
        connect_timeout=3,
        read_timeout=5,
        write_timeout=5,
    ) as connection:
        with connection.cursor() as cursor:
            yield cursor
        connection.commit()
