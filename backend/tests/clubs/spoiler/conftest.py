"""A club room with a reading session, three milestones, threads at each stage, and posts."""

from dataclasses import dataclass

import pytest_asyncio

from src.backend.clubs.reading_session.models.reading_session import DiscussionPrompt, MilestoneProgress
from tests import factories

API = "/api/v1"


@dataclass
class Room:
    setup: object
    reading: object
    m1: object
    m2: object
    m3: object
    t1: object          # thread at stage 1
    t2: object          # thread at stage 2
    final: object       # "Yakuniy" thread (bound to the last stage, finished readers only)
    general: object     # general thread, never gated
    p1: object
    p2: object
    p_final: object
    p_general: object

    @property
    def club(self):
        return self.setup.club

    def session_url(self, path: str = "") -> str:
        return f"{API}/clubs/{self.club.id}/sessions/{self.reading.id}{path}"

    def milestone_url(self, milestone, path: str = "") -> str:
        return self.session_url(f"/milestone/{milestone.id}{path}")

    def thread_posts_url(self, thread, path: str = "/post/") -> str:
        milestone = {self.t1.id: self.m1, self.t2.id: self.m2, self.final.id: self.m3}[thread.id]
        return self.milestone_url(milestone, f"/thread/{thread.id}{path}")

    def general_posts_url(self, thread, path: str = "/post/") -> str:
        return f"{API}/clubs/{self.club.id}/thread/{thread.id}{path}"


async def make_room(db_session, club_type: str = "public") -> Room:
    setup = await factories.make_club_setup(db_session, club_type=club_type)
    work = await factories.make_work(db_session)
    reading = await factories.make_reading_session(db_session, setup.club, work, setup.owner)
    m1 = await factories.make_milestone(db_session, reading, order_index=0)
    m2 = await factories.make_milestone(db_session, reading, order_index=1)
    m3 = await factories.make_milestone(db_session, reading, order_index=2)
    t1 = await factories.make_thread(db_session, setup.club, setup.owner, milestone=m1, title="Stage 1 talk")
    t2 = await factories.make_thread(db_session, setup.club, setup.owner, milestone=m2, title="Stage 2 talk")
    final = await factories.make_thread(db_session, setup.club, setup.owner, milestone=m3, title="Yakuniy",
                                        is_final=True)
    general = await factories.make_thread(db_session, setup.club, setup.owner, title="General")
    p1 = await factories.make_post(db_session, t1, setup.owner, body="stage one secret")
    p2 = await factories.make_post(db_session, t2, setup.owner, body="stage two secret")
    p_final = await factories.make_post(db_session, final, setup.owner, body="the ending")
    p_general = await factories.make_post(db_session, general, setup.owner, body="hello all")
    return Room(setup, reading, m1, m2, m3, t1, t2, final, general, p1, p2, p_final, p_general)


async def set_progress(db_session, room: Room, user, milestone, finished: bool = False) -> MilestoneProgress:
    progress = MilestoneProgress(session_id=room.reading.id, milestone_id=milestone.id, user_id=user.id,
                                 is_finished=finished)
    db_session.add(progress)
    await db_session.flush()
    return progress


async def add_prompt(db_session, milestone, creator, text):
    prompt = DiscussionPrompt(milestone_id=milestone.id, created_by_id=creator.id, text=text)
    db_session.add(prompt)
    await db_session.flush()
    return prompt


def bodies(response) -> list:
    return [post.get("body") for post in response.json()]


@pytest_asyncio.fixture
async def room(db_session):
    return await make_room(db_session)
