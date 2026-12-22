import { describe, it, expect, beforeEach } from "vitest";
import { UserRole } from "~/db/schema";
import * as schema from "~/db/schema";
import { markdown } from "~/lib/text";
import { renderThread, type ThreadComment } from "../index.server";
import {
  addComment,
  addLesson,
  addModule,
  deleteCommentRow,
  setUp,
} from "./fixtures";

let env: ReturnType<typeof setUp>;
let lessonId: number;

beforeEach(() => {
  env = setUp();
  const mod = addModule(env.db, env.base.course.id, 1);
  lessonId = addLesson(env.db, mod.id, 1).id;
});

describe("getLessonThread", () => {
  it("is empty for a lesson that does not exist", () => {
    expect(env.viewer.getLessonThread(9999)).toEqual([]);
  });

  it("nests replies under their question, oldest first", () => {
    const { db, base } = env;
    const q1 = addComment(db, { lessonId, userId: base.user.id }, "First?");
    const q2 = addComment(db, { lessonId, userId: base.user.id }, "Second?");
    addComment(
      db,
      { lessonId, userId: base.instructor.id, parentId: q1.id },
      "Answer"
    );

    const thread = env.viewer.getLessonThread(lessonId);

    expect(thread.map((c) => c.body)).toEqual(["First?", "Second?"]);
    expect(thread[0].id).toBe(q1.id);
    expect(thread[1].id).toBe(q2.id);
    expect(thread[0].replies.map((r) => r.body)).toEqual(["Answer"]);
    expect(thread[1].replies).toEqual([]);
  });

  it("marks the course's instructor and platform admins", () => {
    const { db, base } = env;
    const admin = db
      .insert(schema.users)
      .values({ name: "Admin", email: "a@example.com", role: UserRole.Admin })
      .returning()
      .get();
    const q = addComment(db, { lessonId, userId: base.user.id }, "Q");
    addComment(
      db,
      { lessonId, userId: base.instructor.id, parentId: q.id },
      "From the instructor"
    );
    addComment(
      db,
      { lessonId, userId: admin.id, parentId: q.id },
      "From admin"
    );

    const [question] = env.viewer.getLessonThread(lessonId);

    expect(question.author).toEqual({
      id: base.user.id,
      name: "Test User",
      avatarUrl: null,
      isInstructor: false,
      isPlatformAdmin: false,
    });
    expect(question.replies.map((r) => r.author.isInstructor)).toEqual([
      true,
      false,
    ]);
    expect(question.replies.map((r) => r.author.isPlatformAdmin)).toEqual([
      false,
      true,
    ]);
  });

  it("blanks a deleted question that still has replies", () => {
    const { db, base } = env;
    const q = addComment(db, { lessonId, userId: base.user.id }, "Secret");
    addComment(
      db,
      { lessonId, userId: base.instructor.id, parentId: q.id },
      "Answer"
    );
    deleteCommentRow(db, q.id);

    const [question] = env.viewer.getLessonThread(lessonId);

    expect(question.deleted).toBe(true);
    expect(question.body).toBe("");
    expect(question.editedAt).toBeNull();
    expect(question.replies).toHaveLength(1);
  });

  it("drops a deleted question with no replies left", () => {
    const { db, base } = env;
    const q = addComment(db, { lessonId, userId: base.user.id }, "Gone");
    const reply = addComment(
      db,
      { lessonId, userId: base.instructor.id, parentId: q.id },
      "Also gone"
    );
    deleteCommentRow(db, reply.id);
    deleteCommentRow(db, q.id);

    expect(env.viewer.getLessonThread(lessonId)).toEqual([]);
  });

  it("keeps a live question whose only reply was deleted", () => {
    const { db, base } = env;
    const q = addComment(db, { lessonId, userId: base.user.id }, "Still here");
    const reply = addComment(
      db,
      { lessonId, userId: base.instructor.id, parentId: q.id },
      "Gone"
    );
    deleteCommentRow(db, reply.id);

    const thread = env.viewer.getLessonThread(lessonId);
    expect(thread).toHaveLength(1);
    expect(thread[0].deleted).toBe(false);
    expect(thread[0].replies).toEqual([]);
  });

  it("leaves out a reply to a reply, since replies are one level deep", () => {
    const { db, base } = env;
    const q = addComment(db, { lessonId, userId: base.user.id }, "Q");
    const reply = addComment(
      db,
      { lessonId, userId: base.instructor.id, parentId: q.id },
      "A"
    );
    addComment(db, { lessonId, userId: base.user.id, parentId: reply.id }, "B");

    const thread = env.viewer.getLessonThread(lessonId);
    expect(thread).toHaveLength(1);
    expect(thread[0].replies.map((r) => r.body)).toEqual(["A"]);
    expect(thread[0].replies[0].replies).toEqual([]);
  });

  it("finds a comment by id", () => {
    const q = addComment(env.db, { lessonId, userId: env.base.user.id }, "Hi");
    expect(env.viewer.getCommentById(q.id)?.body).toBe("Hi");
    expect(env.viewer.getCommentById(9999)).toBeUndefined();
  });
});

describe("renderThread", () => {
  const author = {
    id: 1,
    name: "A",
    avatarUrl: null,
    isInstructor: false,
    isPlatformAdmin: false,
  };
  const node = (
    body: string,
    deleted: boolean,
    replies: ThreadComment[] = []
  ): ThreadComment => ({
    id: 1,
    body: markdown(body),
    createdAt: "2026-01-01T00:00:00.000Z",
    editedAt: null,
    deleted,
    author,
    replies,
  });

  it("renders bodies and replies to sanitised HTML", async () => {
    const [rendered] = await renderThread([
      node("**bold**", false, [node("<script>x</script>reply", false)]),
    ]);

    expect(rendered.bodyHtml).toContain("<strong>bold</strong>");
    expect(rendered.replies[0].bodyHtml).not.toContain("<script>");
    expect(rendered.replies[0].bodyHtml).toContain("reply");
  });

  it("renders nothing for a deleted comment", async () => {
    const [rendered] = await renderThread([node("**bold**", true)]);
    expect(rendered.bodyHtml).toBe("");
  });
});
