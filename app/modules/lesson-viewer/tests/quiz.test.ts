import { describe, it, expect, beforeEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "~/db/schema";
import { QuestionType } from "~/db/schema";
import { addLesson, addModule, addQuiz, setUp } from "./fixtures";

let env: ReturnType<typeof setUp>;
let lessonId: number;
let userId: number;

beforeEach(() => {
  env = setUp();
  userId = env.base.user.id;
  const mod = addModule(env.db, env.base.course.id, 1);
  lessonId = addLesson(env.db, mod.id, 1).id;
});

function tenQuestionQuiz() {
  return addQuiz(
    env.db,
    lessonId,
    Array.from({ length: 10 }, () => ({
      type: QuestionType.MultipleChoice,
      options: [false, true],
    }))
  );
}

/** Answers the first `right` questions correctly and the rest wrongly. */
function answers(
  questions: Array<{ id: number; optionIds: number[] }>,
  right: number
) {
  return Object.fromEntries(
    questions.map((q, i) => [q.id, q.optionIds[i < right ? 1 : 0]])
  );
}

describe("reading a quiz", () => {
  it("finds the quiz on a lesson", () => {
    const { quiz } = addQuiz(env.db, lessonId, []);
    expect(env.viewer.getQuizByLessonId(lessonId)?.id).toBe(quiz.id);
    expect(env.viewer.getQuizByLessonId(9999)).toBeUndefined();
  });

  it("finds a quiz by id only within its own lesson", () => {
    const { quiz } = addQuiz(env.db, lessonId, []);
    const mod = addModule(env.db, env.base.course.id, 2);
    const otherLessonId = addLesson(env.db, mod.id, 1).id;

    expect(env.viewer.getQuizForLesson(quiz.id, lessonId)?.id).toBe(quiz.id);
    expect(env.viewer.getQuizForLesson(quiz.id, otherLessonId)).toBeUndefined();
    expect(env.viewer.getQuizForLesson(9999, lessonId)).toBeUndefined();
  });

  it("loads questions in order with their options", () => {
    const { quiz, questions } = addQuiz(env.db, lessonId, [
      { type: QuestionType.MultipleChoice, options: [true, false, false] },
      { type: QuestionType.TrueFalse, options: [false, true] },
    ]);

    const loaded = env.viewer.getQuizWithQuestions(quiz.id);

    expect(loaded?.title).toBe("Check");
    expect(loaded?.questions.map((q) => q.id)).toEqual(
      questions.map((q) => q.id)
    );
    expect(loaded?.questions.map((q) => q.options.length)).toEqual([3, 2]);
  });

  it("returns null for a quiz that does not exist", () => {
    expect(env.viewer.getQuizWithQuestions(9999)).toBeNull();
  });
});

describe("computeResult", () => {
  it("grades each question and records the attempt with its answers", () => {
    const { quiz, questions } = addQuiz(env.db, lessonId, [
      { type: QuestionType.MultipleChoice, options: [false, true, false] },
      { type: QuestionType.TrueFalse, options: [true, false] },
      { type: QuestionType.MultipleChoice, options: [true, false] },
    ]);
    const [mc, tf, skipped] = questions;

    const result = env.viewer.computeResult(userId, quiz.id, {
      [mc.id]: mc.optionIds[1],
      [tf.id]: tf.optionIds[1],
    });

    expect(result).toMatchObject({
      totalCorrect: 1,
      totalQuestions: 3,
      score: 1 / 3,
      passed: false,
      grade: "F",
    });
    expect(result?.questionResults).toEqual([
      {
        questionId: mc.id,
        correct: true,
        selectedOptionId: mc.optionIds[1],
        correctOptionId: mc.optionIds[1],
      },
      {
        questionId: tf.id,
        correct: false,
        selectedOptionId: tf.optionIds[1],
        correctOptionId: tf.optionIds[0],
      },
      {
        questionId: skipped.id,
        correct: false,
        selectedOptionId: null,
        correctOptionId: null,
      },
    ]);

    const stored = env.db
      .select()
      .from(schema.quizAnswers)
      .where(eq(schema.quizAnswers.attemptId, result?.attemptId ?? -1))
      .all();
    expect(stored.map((a) => [a.questionId, a.selectedOptionId])).toEqual([
      [mc.id, mc.optionIds[1]],
      [tf.id, tf.optionIds[1]],
    ]);
    expect(env.viewer.getBestAttempt(userId, quiz.id)?.id).toBe(
      result?.attemptId
    );
  });

  it.each([
    [10, "A", true],
    [9, "A", true],
    [8, "B", true],
    [7, "C", false],
    [6, "D", false],
    [5, "F", false],
  ])("scores %i of 10 as %s (passed: %s)", (right, grade, passed) => {
    const { quiz, questions } = tenQuestionQuiz();
    const result = env.viewer.computeResult(
      userId,
      quiz.id,
      answers(questions, right)
    );
    expect(result).toMatchObject({
      score: right / 10,
      grade,
      passed,
      totalCorrect: right,
    });
  });

  it("scores a quiz with no questions as 0", () => {
    const { quiz } = addQuiz(env.db, lessonId, []);
    expect(env.viewer.computeResult(userId, quiz.id, {})).toMatchObject({
      score: 0,
      passed: false,
      grade: "F",
      totalQuestions: 0,
    });
  });

  it("returns null and records nothing for a quiz that does not exist", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(env.viewer.computeResult(userId, 9999, {})).toBeNull();
    expect(logged).toHaveBeenCalledWith("quiz not found");
    expect(env.db.select().from(schema.quizAttempts).all()).toEqual([]);
    logged.mockRestore();
  });

  it("returns null when the attempt cannot be written", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { quiz, questions } = addQuiz(env.db, lessonId, [
      { type: QuestionType.MultipleChoice, options: [true] },
    ]);
    const result = env.viewer.computeResult(9999, quiz.id, {
      [questions[0].id]: questions[0].optionIds[0],
    });
    expect(result).toBeNull();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("counts only the first option marked correct", () => {
    const { quiz, questions } = addQuiz(env.db, lessonId, [
      { type: QuestionType.MultipleChoice, options: [false, true, true] },
    ]);
    const [question] = questions;

    const first = env.viewer.computeResult(userId, quiz.id, {
      [question.id]: question.optionIds[1],
    });
    const second = env.viewer.computeResult(userId, quiz.id, {
      [question.id]: question.optionIds[2],
    });

    expect(first?.questionResults[0].correct).toBe(true);
    expect(second?.questionResults[0]).toMatchObject({
      correct: false,
      correctOptionId: question.optionIds[1],
    });
  });

  it("records nothing when an answer cannot be written", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { quiz, questions } = addQuiz(env.db, lessonId, [
      { type: QuestionType.MultipleChoice, options: [true] },
      { type: QuestionType.MultipleChoice, options: [true] },
    ]);
    const result = env.viewer.computeResult(userId, quiz.id, {
      [questions[0].id]: questions[0].optionIds[0],
      [questions[1].id]: 9999,
    });
    expect(result).toBeNull();
    expect(env.viewer.getBestAttempt(userId, quiz.id)).toBeUndefined();
    logged.mockRestore();
  });
});

describe("getBestAttempt", () => {
  it("is undefined before any attempt", () => {
    const { quiz } = tenQuestionQuiz();
    expect(env.viewer.getBestAttempt(userId, quiz.id)).toBeUndefined();
  });

  it("returns the highest-scoring attempt for this Student", () => {
    const { quiz, questions } = tenQuestionQuiz();
    env.viewer.computeResult(userId, quiz.id, answers(questions, 4));
    const best = env.viewer.computeResult(
      userId,
      quiz.id,
      answers(questions, 9)
    );
    env.viewer.computeResult(userId, quiz.id, answers(questions, 6));
    env.viewer.computeResult(
      env.base.instructor.id,
      quiz.id,
      answers(questions, 10)
    );

    expect(env.viewer.getBestAttempt(userId, quiz.id)?.id).toBe(
      best?.attemptId
    );
  });
});
