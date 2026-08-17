"""Database models for the manga library."""
from datetime import datetime
from sqlalchemy import (
    create_engine, Column, Integer, String, Boolean, DateTime, ForeignKey, Text
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

Base = declarative_base()


class Series(Base):
    """A series is a folder in ~/Manga. If it contains exactly one chapter
    file, it's treated as a one-shot. Otherwise it's a multi-chapter series
    read in sequence."""
    __tablename__ = "series"

    id = Column(Integer, primary_key=True)
    title = Column(String, nullable=False)
    folder_path = Column(String, nullable=False, unique=True)
    is_oneshot = Column(Boolean, default=False)

    # Metadata (mostly sourced from ComicInfo.xml, editable in-app)
    summary = Column(Text, default="")
    series_name = Column(String, default="")  # ComicInfo <Series> - parody/original series
    groups = Column(String, default="")  # circle/group, comma separated
    writer = Column(String, default="")
    characters = Column(String, default="")
    tags = Column(String, default="")  # comma separated
    genre = Column(String, default="")
    language = Column(String, default="")
    translated = Column(Boolean, default=False)
    black_and_white = Column(Boolean, default=True)
    year = Column(Integer, nullable=True)
    month = Column(Integer, nullable=True)
    day = Column(Integer, nullable=True)
    url = Column(String, default="")

    # Reading preferences
    reading_direction = Column(String, default="rtl")  # "ltr" or "rtl"

    # Cover: relative path to a cached cover image, or "chapter:N:page:M" ref
    cover_path = Column(String, default="")

    date_added = Column(DateTime, default=datetime.utcnow)

    chapters = relationship(
        "Chapter", back_populates="series",
        cascade="all, delete-orphan", order_by="Chapter.sort_order"
    )


class Chapter(Base):
    __tablename__ = "chapters"

    id = Column(Integer, primary_key=True)
    series_id = Column(Integer, ForeignKey("series.id"), nullable=False)
    file_path = Column(String, nullable=False)  # abs path to cbz/zip/folder
    display_name = Column(String, nullable=False)
    chapter_number = Column(String, default="")  # parsed, e.g. "1", "12.5"
    sort_order = Column(Integer, default=0)
    page_count = Column(Integer, default=0)

    # Reading progress
    last_page_read = Column(Integer, default=0)  # 0-indexed
    finished = Column(Boolean, default=False)
    last_read_at = Column(DateTime, nullable=True)

    series = relationship("Series", back_populates="chapters")


def get_engine(db_path: str):
    return create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})


def init_db(db_path: str):
    engine = get_engine(db_path)
    Base.metadata.create_all(engine)
    return engine


def get_session_factory(engine):
    return sessionmaker(bind=engine, autoflush=False, autocommit=False)
