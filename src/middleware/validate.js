// Runs a Zod schema against the request before the controller sees it.
//
// Usage: router.post('/register', validate({ body: registerSchema }), register)
//
// On success, req.body is replaced by the *parsed* value: trimmed, lower-cased,
// unknown fields stripped. On failure Zod throws a ZodError, which the error
// handler turns into a 400 response listing each invalid field.
//
// Express 5 makes req.query read-only, so parsed query/params go to req.validated.
export function validate(schemas) {
  return (req, res, next) => {
    req.validated = {};
    if (schemas.body) req.body = req.validated.body = schemas.body.parse(req.body ?? {});
    if (schemas.query) req.validated.query = schemas.query.parse(req.query);
    if (schemas.params) req.validated.params = schemas.params.parse(req.params);
    next();
  };
}
