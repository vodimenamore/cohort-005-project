import { describe, it, expect, beforeEach } from "vitest";
import { flattenCourseLessons } from "../index.server";
import { addLesson, addModule, setUp } from "./fixtures";

let env: ReturnType<typeof setUp>;

beforeEach(() => {
  env = setUp();
});

describe("getCourseWithDetails", () => {
  it("returns null for a course that does not exist", () => {
    expect(env.viewer.getCourseWithDetails(9999)).toBeNull();
  });

  it("joins the instructor and category", () => {
    const course = env.viewer.getCourseWithDetails(env.base.course.id);
    expect(course).toMatchObject({
      id: env.base.course.id,
      title: "Test Course",
      slug: "test-course",
      instructorName: "Test Instructor",
      categoryName: "Programming",
    });
  });

  it("returns no modules for an empty course", () => {
    const course = env.viewer.getCourseWithDetails(env.base.course.id);
    expect(course?.modules).toEqual([]);
  });

  it("orders modules and their lessons by position", () => {
    const { db, base } = env;
    const second = addModule(db, base.course.id, 2);
    const first = addModule(db, base.course.id, 1);
    addLesson(db, first.id, 2);
    addLesson(db, first.id, 1);
    addLesson(db, second.id, 1);

    const course = env.viewer.getCourseWithDetails(base.course.id);

    expect(
      course?.modules.map((m) => ({
        title: m.title,
        lessons: m.lessons.map((l) => l.title),
      }))
    ).toEqual([
      { title: "Module 1", lessons: ["Lesson 1", "Lesson 2"] },
      { title: "Module 2", lessons: ["Lesson 1"] },
    ]);
  });
});

describe("single-row lookups", () => {
  it("finds a lesson, its module, and the course behind the lesson", () => {
    const { db, base, viewer } = env;
    const mod = addModule(db, base.course.id, 1);
    const lesson = addLesson(db, mod.id, 1);

    expect(viewer.getLessonById(lesson.id)?.title).toBe("Lesson 1");
    expect(viewer.getModuleById(mod.id)?.title).toBe("Module 1");
    expect(viewer.getCourseForLesson(lesson.id)).toEqual({
      courseId: base.course.id,
      courseTitle: "Test Course",
      courseSlug: "test-course",
      instructorId: base.instructor.id,
    });
  });

  it("returns undefined for ids that do not exist", () => {
    expect(env.viewer.getLessonById(9999)).toBeUndefined();
    expect(env.viewer.getModuleById(9999)).toBeUndefined();
    expect(env.viewer.getCourseForLesson(9999)).toBeUndefined();
    expect(env.viewer.getUserById(9999)).toBeUndefined();
  });

  it("finds a user", () => {
    expect(env.viewer.getUserById(env.base.instructor.id)?.name).toBe(
      "Test Instructor"
    );
  });
});

describe("flattenCourseLessons", () => {
  it("lists every lesson in course order with its module", () => {
    expect(
      flattenCourseLessons({
        modules: [
          {
            id: 1,
            title: "Basics",
            lessons: [
              { id: 10, title: "Intro", moduleId: 1 },
              { id: 11, title: "Setup", moduleId: 1 },
            ],
          },
          {
            id: 2,
            title: "Deeper",
            lessons: [{ id: 20, title: "Generics", moduleId: 2 }],
          },
        ],
      })
    ).toEqual([
      { id: 10, title: "Intro", moduleId: 1, moduleTitle: "Basics" },
      { id: 11, title: "Setup", moduleId: 1, moduleTitle: "Basics" },
      { id: 20, title: "Generics", moduleId: 2, moduleTitle: "Deeper" },
    ]);
  });
});
