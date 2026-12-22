import { describe, it, expect, beforeEach } from "vitest";
import { LessonProgressStatus } from "~/db/schema";
import {
  addLesson,
  addModule,
  addOtherCourseLesson,
  addWatchEvent,
  setUp,
} from "./fixtures";

let env: ReturnType<typeof setUp>;
let lessonIds: number[];
let userId: number;
const NOW = new Date("2026-03-01T12:00:00.000Z");

beforeEach(() => {
  env = setUp();
  userId = env.base.user.id;
  const mod = addModule(env.db, env.base.course.id, 1);
  lessonIds = [1, 2].map((p) => addLesson(env.db, mod.id, p).id);
});

describe("lesson progress", () => {
  it("has no progress before the Student opens the lesson", () => {
    expect(env.viewer.getLessonProgress(userId, lessonIds[0])).toBeUndefined();
  });

  it("marks a new lesson in progress", () => {
    env.viewer.markLessonInProgress(userId, lessonIds[0]);
    expect(env.viewer.getLessonProgress(userId, lessonIds[0])?.status).toBe(
      LessonProgressStatus.InProgress
    );
  });

  it("marks a new lesson complete with a completion time", () => {
    env.viewer.markLessonComplete(userId, lessonIds[0], NOW);
    const progress = env.viewer.getLessonProgress(userId, lessonIds[0]);
    expect(progress?.status).toBe(LessonProgressStatus.Completed);
    expect(progress?.completedAt).toBe(NOW.toISOString());
  });

  it("completes a lesson already in progress without a second row", () => {
    env.viewer.markLessonInProgress(userId, lessonIds[0]);
    env.viewer.markLessonComplete(userId, lessonIds[0], NOW);
    const rows = env.viewer.getLessonProgressForCourse(
      userId,
      env.base.course.id
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe(LessonProgressStatus.Completed);
    expect(rows[0].completedAt).toBe(NOW.toISOString());
  });

  it("leaves a completed lesson completed when it is opened again", () => {
    env.viewer.markLessonComplete(userId, lessonIds[0], NOW);
    const again = env.viewer.markLessonInProgress(userId, lessonIds[0]);
    expect(again.status).toBe(LessonProgressStatus.Completed);
    expect(env.viewer.getLessonProgress(userId, lessonIds[0])?.status).toBe(
      LessonProgressStatus.Completed
    );
  });

  it("moves a not-started lesson to in progress", () => {
    env.viewer.markLessonInProgress(userId, lessonIds[0]);
    env.viewer.markLessonInProgress(userId, lessonIds[0]);
    expect(
      env.viewer.getLessonProgressForCourse(userId, env.base.course.id)
    ).toHaveLength(1);
  });

  it("lists only this Student's progress in this course", () => {
    env.viewer.markLessonComplete(userId, lessonIds[0], NOW);
    env.viewer.markLessonInProgress(userId, lessonIds[1]);
    env.viewer.markLessonComplete(env.base.instructor.id, lessonIds[0], NOW);

    const rows = env.viewer.getLessonProgressForCourse(
      userId,
      env.base.course.id
    );
    expect(rows.map((r) => [r.lessonId, r.status]).sort()).toEqual([
      [lessonIds[0], LessonProgressStatus.Completed],
      [lessonIds[1], LessonProgressStatus.InProgress],
    ]);
  });

  it("leaves out progress on another course's lessons", () => {
    const other = addOtherCourseLesson(env.db, env.base);
    env.viewer.markLessonComplete(userId, lessonIds[0], NOW);
    env.viewer.markLessonComplete(userId, other.lesson.id, NOW);

    expect(
      env.viewer
        .getLessonProgressForCourse(userId, env.base.course.id)
        .map((r) => r.lessonId)
    ).toEqual([lessonIds[0]]);
    expect(
      env.viewer
        .getLessonProgressForCourse(userId, other.course.id)
        .map((r) => r.lessonId)
    ).toEqual([other.lesson.id]);
  });

  it("lists nothing for a course with no modules", () => {
    env.viewer.markLessonComplete(userId, lessonIds[0], NOW);
    expect(env.viewer.getLessonProgressForCourse(userId, 9999)).toEqual([]);
  });

  it("lists nothing for a course whose modules have no lessons", () => {
    const other = setUp();
    addModule(other.db, other.base.course.id, 1);
    const elsewhere = addOtherCourseLesson(other.db, other.base);
    other.viewer.markLessonComplete(
      other.base.user.id,
      elsewhere.lesson.id,
      NOW
    );

    expect(
      other.viewer.getLessonProgressForCourse(
        other.base.user.id,
        other.base.course.id
      )
    ).toEqual([]);
  });
});

describe("watch position and progress", () => {
  it("starts at 0 with no watch events", () => {
    expect(env.viewer.getLastWatchPosition(userId, lessonIds[0])).toBe(0);
    expect(env.viewer.calculateWatchProgress(userId, lessonIds[0], 600)).toBe(
      0
    );
  });

  it("resumes from the latest event, not the furthest", () => {
    addWatchEvent(
      env.db,
      { userId, lessonId: lessonIds[0], positionSeconds: 300 },
      "2026-01-01T10:00:00.000Z"
    );
    addWatchEvent(
      env.db,
      { userId, lessonId: lessonIds[0], positionSeconds: 120 },
      "2026-01-01T10:05:00.000Z"
    );
    addWatchEvent(
      env.db,
      { userId, lessonId: lessonIds[1], positionSeconds: 50 },
      "2026-01-01T10:10:00.000Z"
    );

    expect(env.viewer.getLastWatchPosition(userId, lessonIds[0])).toBe(120);
  });

  it("measures progress from the furthest position reached", () => {
    addWatchEvent(
      env.db,
      { userId, lessonId: lessonIds[0], positionSeconds: 300 },
      "2026-01-01T10:00:00.000Z"
    );
    addWatchEvent(
      env.db,
      { userId, lessonId: lessonIds[0], positionSeconds: 120 },
      "2026-01-01T10:05:00.000Z"
    );
    addWatchEvent(
      env.db,
      {
        userId: env.base.instructor.id,
        lessonId: lessonIds[0],
        positionSeconds: 590,
      },
      "2026-01-01T10:05:00.000Z"
    );

    expect(env.viewer.calculateWatchProgress(userId, lessonIds[0], 600)).toBe(
      50
    );
  });

  it("rounds and caps progress at 100", () => {
    addWatchEvent(
      env.db,
      { userId, lessonId: lessonIds[0], positionSeconds: 200 },
      "2026-01-01T10:00:00.000Z"
    );
    expect(env.viewer.calculateWatchProgress(userId, lessonIds[0], 300)).toBe(
      67
    );
    expect(env.viewer.calculateWatchProgress(userId, lessonIds[0], 100)).toBe(
      100
    );
  });

  it("reports 0 for a video with no length", () => {
    addWatchEvent(
      env.db,
      { userId, lessonId: lessonIds[0], positionSeconds: 200 },
      "2026-01-01T10:00:00.000Z"
    );
    expect(env.viewer.calculateWatchProgress(userId, lessonIds[0], 0)).toBe(0);
  });
});
