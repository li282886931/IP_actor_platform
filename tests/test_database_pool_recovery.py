import os
os.environ.setdefault("DATABASE_URL", "sqlite://")

from sqlalchemy import create_engine, text
from app.database import create_engine_kwargs


def test_non_sqlite_pool_reconnects_when_idle_connection_has_closed():
    # Use the same generic pool options with a local DBAPI connection.
    # Closing the returned idle connection reproduces server idle disconnects.
    engine = create_engine("sqlite://", **create_engine_kwargs("mysql+pymysql://"))
    try:
        with engine.connect() as connection:
            previous = connection.connection.driver_connection
            assert connection.execute(text("SELECT 1")).scalar_one() == 1
        previous.close()
        with engine.connect() as connection:
            assert connection.connection.driver_connection is not previous
            assert connection.execute(text("SELECT 1")).scalar_one() == 1
    finally:
        engine.dispose()
