const { validate } = require('@forge/manifest');

validate(false).then((result) => {
  const errors = (result.errors ?? []).filter((error) => error.level !== 'warning');
  const warnings = (result.errors ?? []).filter((error) => error.level === 'warning');
  for (const warning of warnings) {
    const line = warning.line ? `:${warning.line}` : '';
    console.warn(`warning${line} ${warning.message}`);
  }
  if (!result.success || errors.length > 0) {
    for (const error of errors) {
      const line = error.line ? `:${error.line}` : '';
      console.error(`error${line} ${error.message}`);
    }
    process.exit(1);
  }
  console.log('manifest.yml is valid');
}).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
