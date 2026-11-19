from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.exceptions.book import InvalidWorkEditionError
from src.backend.catalog.books.managers.edition import EditionManager
from src.backend.catalog.books.managers.work import WorkManager
from src.backend.identity.follow.managers.follow import FollowManager
from src.backend.library.shelf.managers.shelf import ShelfManager
from src.backend.library.shelf.exceptions.shelf import IsNotShelfOwnerError, ShelfNotFoundError, WorkAlreadyInShelfError, \
    NotStatusShelfError
from src.backend.identity.auth.models.auth import User
from src.backend.library.shelf.permissions.shelf import is_shelf_owner
from src.backend.library.shelf.exceptions.shelf import PrivateShelfError, ShelfItemNotFoundError
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from src.backend.library.shelf.repositories.shelf_item import ShelfItemRepository
from src.backend.library.shelf.schemas.shelf import CreateShelfItem, ShelfVisibility, UpdateShelfItemEdition, MoveShelfItem


class ShelfItemManager:
    """Handles shelf item business logic: adding, removing, and moving works between shelves."""

    def __init__(
            self,
            session: AsyncSession
    ):

        self.session = session
        self.shelf_item_repo = ShelfItemRepository(session)
        self.follow_manager = FollowManager(session)
        self.work_manager = WorkManager(session)
        self.edition_manager = EditionManager(session)
        self.shelf_manager = ShelfManager(session)


    async def add_to_shelf(
            self,
            user: User,
            shelf: Shelf,
            request: CreateShelfItem
    ) -> ShelfItem:
        """Adds a work, and optionally a specific edition, to a shelf.

        Args:
            user: User adding the item.
            shelf: Shelf the item is being added to.
            request: CreateShelfItem payload with the work and optional edition IDs.

        Returns:
            Newly created ShelfItem instance.

        Raises:
            IsNotShelfOwnerError: When the user does not own the shelf.
            WorkNotFoundError: When the given work does not exist.
            EditionNotFoundError: When the given edition does not exist.
            InvalidWorkEditionError: When the given edition does not belong to the given work.
            WorkAlreadyInShelfError: When the work is already present in one of the user's shelves.
        """
        await is_shelf_owner(user, shelf)

        work = await self.work_manager.get_work_by_id(request.work_id)
        edition = await self.edition_manager.get_edition_by_id(request.edition_id) if request.edition_id else None

        if edition and edition.work_id != work.id:
            raise InvalidWorkEditionError("Invalid work edition")

        if shelf.is_default:
            await self.shelf_item_repo.lock_status_shelves(user.id)
            exists = await self.shelf_item_repo.exists_in_default_shelf(user.id, request.work_id)
            if exists:
                raise WorkAlreadyInShelfError("Work is already added to shelf")

        try:
            result = await self.shelf_item_repo.add_to_shelf(
                shelf_id=shelf.id,
                work_id=work.id,
                edition_id=edition.id if edition else None,
            )
            await self.session.commit()
            return await self.shelf_item_repo.get_shelf_item_by_id(result.id)
        except IntegrityError:
            raise WorkAlreadyInShelfError("Work is already added to shelf")

    async def remove_from_shelf(
            self,
            user: User,
            shelf_item: ShelfItem,
    ) -> None:
        """Removes an item from its shelf.

        Args:
            user: User requesting the removal.
            shelf_item: ShelfItem to remove.

        Raises:
            ShelfNotFoundError: When the shelf item has no associated shelf.
            IsNotShelfOwnerError: When the user does not own the shelf.
        """
        shelf = await self.shelf_item_repo.get_shelf_by_item(shelf_item.id)
        if not shelf:
            raise ShelfNotFoundError("Shelf not found")

        await is_shelf_owner(user, shelf)

        result = await self.shelf_item_repo.remove_from_shelf(
            shelf_item=shelf_item
        )
        await self.session.commit()
        return result

    async def update_edition(
            self,
            user: User,
            shelf: Shelf,
            shelf_item: ShelfItem,
            request: UpdateShelfItemEdition
    ) -> None:
        """Sets a shelf item's preferred edition of its work.

        Args:
            user: User requesting the update.
            shelf: Shelf that owns the shelf item.
            shelf_item: ShelfItem whose preferred edition is being set.
            request: UpdateShelfItemEdition payload with the new edition ID.

        Raises:
            IsNotShelfOwnerError: When the user does not own the shelf.
            EditionNotFoundError: When the given edition does not exist.
            InvalidWorkEditionError: When the given edition does not belong to the
                shelf item's work.
        """
        await is_shelf_owner(user, shelf)

        edition = await self.edition_manager.get_edition_by_id(request.edition_id) if request.edition_id else None
        if edition and edition.work_id != shelf_item.work_id:
            raise InvalidWorkEditionError("Invalid work edition")

        await self.shelf_item_repo.update_edition(
            shelf_item=shelf_item,
            edition_id=edition.id if edition else None,
        )
        await self.session.commit()

    async def change_shelf(
            self,
            user: User,
            shelf_item: ShelfItem,
            shelf: Shelf
    ) -> None:
        """Moves a shelf item to a different shelf.

        Args:
            user: User requesting the move.
            shelf_item: ShelfItem to move.
            shelf: Destination shelf.

        Raises:
            IsNotShelfOwnerError: When the user does not own the destination shelf.
        """
        await is_shelf_owner(user, shelf)

        result = await self.shelf_item_repo.change_shelf(
            shelf_item=shelf_item,
            shelf_id=shelf.id
        )
        await self.session.commit()
        return result

    async def move_to_status_shelf(
            self,
            user: User,
            shelf: Shelf,
            shelf_item: ShelfItem,
            request: MoveShelfItem
    ) -> ShelfItem:
        """Moves a shelf item between the user's status shelves (want to read, reading, read, ...),
        keeping its reading periods and progress logs.

        Args:
            user: User requesting the move.
            shelf: Shelf the item is on now.
            shelf_item: ShelfItem to move.
            request: MoveShelfItem payload with the destination shelf ID.

        Returns:
            The moved ShelfItem instance.

        Raises:
            IsNotShelfOwnerError: When the user does not own both shelves.
            ShelfNotFoundError: When the destination shelf does not exist.
            NotStatusShelfError: When either shelf is a custom shelf.
            WorkAlreadyInShelfError: When the destination shelf already has the work.
        """
        await is_shelf_owner(user, shelf)
        target = await self.shelf_manager.get_shelf_by_id(request.shelf_id)
        await is_shelf_owner(user, target)

        if not shelf.is_default or not target.is_default:
            raise NotStatusShelfError("Items can only be moved between status shelves")

        if target.id != shelf.id:
            try:
                await self.shelf_item_repo.change_shelf(shelf_item=shelf_item, shelf_id=target.id)
                await self.session.commit()
            except IntegrityError:
                raise WorkAlreadyInShelfError("Work is already added to shelf")
        return await self.shelf_item_repo.get_shelf_item_by_id(shelf_item.id)

    async def get_user_shelf_items(
            self,
            user: User,
            current_user: User,
            shelf: Shelf
    ) -> list[ShelfItem]:
        """Lists a shelf's items after verifying the current user can view the shelf.

        Args:
            user: Owner of the shelf.
            current_user: User requesting the items.
            shelf: Shelf whose items are being listed.

        Returns:
            List of ShelfItem instances on the shelf.

        Raises:
            PrivateShelfError: When the shelf's visibility does not permit the current
                user to view it.
        """
        # The shelf must belong to the user in the URL; otherwise any user_id could unlock it.
        if shelf.user_id != user.id:
            raise ShelfNotFoundError("Shelf not found")
        await self.shelf_manager.ensure_can_view_shelf(shelf, current_user)
        items = await self.shelf_item_repo.get_shelf_items(shelf.id)
        return items

    async def get_my_shelf_items(
            self,
            user: User,
            shelf: Shelf
    ) -> list[ShelfItem]:
        """Lists the items on a shelf owned by the given user.

        Args:
            user: User requesting the items, expected to own the shelf.
            shelf: Shelf whose items are being listed.

        Returns:
            List of ShelfItem instances on the shelf.

        Raises:
            IsNotShelfOwnerError: When the user does not own the shelf.
        """
        if user.id != shelf.user_id:
            raise IsNotShelfOwnerError("Is not shelf owner")
        items = await self.shelf_item_repo.get_shelf_items(shelf.id)
        return items

    async def get_visible_shelf_item(
            self,
            viewer: User,
            shelf: Shelf,
            shelf_item: ShelfItem,
    ) -> ShelfItem:
        """Returns a shelf item if the viewer may see its shelf.

        Args:
            viewer: User reading it.
            shelf: Shelf from the URL (the item is already checked to be on it).
            shelf_item: Shelf item.

        Returns:
            The ShelfItem.
        """
        await self.shelf_manager.ensure_can_view_shelf(shelf, viewer)
        return shelf_item

    async def get_shelf_item_by_id(
            self,
            shelf_item_id: int,
    ) -> ShelfItem:
        """Fetches a single shelf item by ID.

        Args:
            shelf_item_id: ID of the shelf item to fetch.

        Returns:
            Matching ShelfItem instance.

        Raises:
            ShelfItemNotFoundError: When no shelf item matches the ID.
        """
        result = await self.shelf_item_repo.get_shelf_item_by_id(shelf_item_id=shelf_item_id)
        if not result:
            raise ShelfItemNotFoundError("Shelf item not found")
        return result

    async def get_shelf_by_item(
            self,
            shelf_item_id: int
    ) -> Shelf:
        """Fetches the shelf that contains the given shelf item.

        Args:
            shelf_item_id: ID of the shelf item whose shelf is being fetched.

        Returns:
            Matching Shelf instance.

        Raises:
            ShelfNotFoundError: When no shelf contains a shelf item with this ID.
        """
        result = await self.shelf_item_repo.get_shelf_by_item(shelf_item_id=shelf_item_id)
        if not result:
            raise ShelfNotFoundError("Shelf not found")
        return result

