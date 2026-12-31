from pydantic import BaseModel


class TagChange(BaseModel):
    """A user edit of a relation tag, None means that the tag does not exist."""

    # the value on OSM the edit is based on, used to detect conflicting edits
    old: str | None
    new: str | None
