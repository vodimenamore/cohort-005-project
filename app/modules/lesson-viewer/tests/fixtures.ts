import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { markdown } from "~/lib/text";
import { createLessonViewer } from "../index.server";

export function setUp() {
  const db = createTestDb();
  const base = seedBaseData(db);
  const viewer = createLessonViewer(db);
  return { db, base, viewer };
}

export function addModule(db: TestDb, courseId: number, position: number) {
  return db
    .insert(schema.modules)
    .values({ courseId, title: `Module ${position}`, position })
    .returning()
    .get();
}

export function addLesson(db: TestDb, moduleId: number, position: number) {
  return db
    .insert(schema.lessons)
    .values({ moduleId, title: `Lesson ${position}`, position })
    .returning()
    .get();
}

export function addWatchEvent(
  db: TestDb,
  event: { userId: number; lessonId: number; positionSeconds: number },
  createdAt: string
) {
  db.insert(schema.videoWatchEvents)
    .values({ ...event, eventType: "progress", createdAt })
    .run();
}

export function addComment(
  db: TestDb,
  comment: { lessonId: number; userId: number; parentId?: number },
  body: string
) {
  return db
    .insert(schema.comments)
    .values({ ...comment, body: markdown(body) })
    .returning()
    .get();
}

export function deleteCommentRow(db: TestDb, commentId: number) {
  db.update(schema.comments)
    .set({ deletedAt: new Date().toISOString() })
    .where(eq(schema.comments.id, commentId))
    .run();
}

type QuestionSpec = {
  type: schema.QuestionType;
  /** One entry per option; true marks a correct option. */
  options: boolean[];
};

/** A quiz with its questions in order. Returns option ids per question. */
export function addQuiz(
  db: TestDb,
  lessonId: number,
  questions: QuestionSpec[]
) {
  const quiz = db
    .insert(schema.quizzes)
    .values({ lessonId, title: "Check", passingScore: 0.7 })
    .returning()
    .get();

  const added = questions.map((spec, index) => {
    const question = db
      .insert(schema.quizQuestions)
      .values({
        quizId: quiz.id,
        questionText: `Question ${index + 1}`,
        questionType: spec.type,
        position: index + 1,
      })
      .returning()
      .get();
    const optionIds = spec.options.map(
      (isCorrect, i) =>
        db
          .insert(schema.quizOptions)
          .values({
            questionId: question.id,
            optionText: `Option ${i + 1}`,
            isCorrect,
          })
          .returning()
          .get().id
    );
    return { id: question.id, optionIds };
  });

  return { quiz, questions: added };
}

/** A second published course by the same instructor, with one lesson. */
export function addOtherCourseLesson(
  db: TestDb,
  base: { instructor: { id: number }; category: { id: number } }
) {
  const course = db
    .insert(schema.courses)
    .values({
      title: "Other Course",
      slug: "other-course",
      description: "Another course",
      salesCopy: markdown("Other"),
      instructorId: base.instructor.id,
      categoryId: base.category.id,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();
  const mod = addModule(db, course.id, 1);
  return { course, lesson: addLesson(db, mod.id, 1) };
}
