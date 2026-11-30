/**
 * Which course codes the courses.mooc.fi API will register, and why it refuses the rest.
 *
 * Shared by section 3 and the course code check so the two cannot drift: a code the check
 * calls valid has to be one the import accepts.
 */

/**
 * The message courseNotAllowed carries, or undefined when the code may be registered.
 * `course` is Suotar's own course row, undefined when it does not carry the code.
 */
const courseNotAllowedReason = (course) => {
  if (!course) return 'Suotar does not carry this course code.'
  return undefined
}

module.exports = { courseNotAllowedReason }
