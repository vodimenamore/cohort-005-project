import { db } from "~/db";
import type { Db } from "./lib/db";
import {
  getCourseForLesson,
  getCourseWithDetails,
  getLessonById,
  getModuleById,
  getUserById,
} from "./lib/course";
import {
  calculateWatchProgress,
  getLastWatchPosition,
  getLessonProgress,
  getLessonProgressForCourse,
  markLessonComplete,
  markLessonInProgress,
} from "./lib/progress";
import { getCommentById, getLessonThread } from "./lib/thread";
import {
  computeResult,
  getBestAttempt,
  getQuizByLessonId,
  getQuizForLesson,
  getQuizWithQuestions,
} from "./lib/quiz";

export type { Db };
export { flattenCourseLessons, type FlatLesson } from "./lib/course";
export { renderThread, type ThreadComment } from "./lib/thread";

/**
 * What the Lesson page reads and writes, bound to a database. The app uses
 * `lessonViewer`, which reads the app database; tests build their own
 * against a test database.
 */
export function createLessonViewer(database: Db) {
  return {
    /** The course with its instructor, category, modules and lessons. */
    getCourseWithDetails: (courseId: number) =>
      getCourseWithDetails(database, courseId),
    getLessonById: (lessonId: number) => getLessonById(database, lessonId),
    getModuleById: (moduleId: number) => getModuleById(database, moduleId),
    getUserById: (userId: number) => getUserById(database, userId),
    getCourseForLesson: (lessonId: number) =>
      getCourseForLesson(database, lessonId),

    getLessonProgress: (userId: number, lessonId: number) =>
      getLessonProgress(database, userId, lessonId),
    getLessonProgressForCourse: (userId: number, courseId: number) =>
      getLessonProgressForCourse(database, userId, courseId),
    markLessonComplete: (userId: number, lessonId: number, now: Date) =>
      markLessonComplete(database, { userId, lessonId, now }),
    /** Leaves a completed lesson completed. */
    markLessonInProgress: (userId: number, lessonId: number) =>
      markLessonInProgress(database, userId, lessonId),
    /** Seconds into the video at the Student's latest watch event, or 0. */
    getLastWatchPosition: (userId: number, lessonId: number) =>
      getLastWatchPosition(database, userId, lessonId),
    /** Furthest position reached as a percentage of the video, capped at 100. */
    calculateWatchProgress: (
      userId: number,
      lessonId: number,
      videoDurationSeconds: number
    ) =>
      calculateWatchProgress(database, {
        userId,
        lessonId,
        videoDurationSeconds,
      }),

    getCommentById: (commentId: number) => getCommentById(database, commentId),
    /** Top-level comments with their replies, oldest first. */
    getLessonThread: (lessonId: number) => getLessonThread(database, lessonId),

    getQuizByLessonId: (lessonId: number) =>
      getQuizByLessonId(database, lessonId),
    /** Undefined when the quiz is in another lesson, so its id can't reach it. */
    getQuizForLesson: (quizId: number, lessonId: number) =>
      getQuizForLesson(database, quizId, lessonId),
    getQuizWithQuestions: (quizId: number) =>
      getQuizWithQuestions(database, quizId),
    getBestAttempt: (userId: number, quizId: number) =>
      getBestAttempt(database, userId, quizId),
    /** Grades the answers and records the attempt. Null if the quiz is gone. */
    computeResult: (
      userId: number,
      quizId: number,
      selectedAnswers: Record<number, number>
    ) => computeResult(database, { userId, quizId, selectedAnswers }),
  };
}

export const lessonViewer = createLessonViewer(db);
