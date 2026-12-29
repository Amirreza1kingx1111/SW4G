# Contributing to SW4G

Thank you for helping improve SW4G.

## Before starting

1. Read the [README](README.md), [project status](docs/PROJECT_STATUS.md), and [architecture notes](docs/ARCHITECTURE.md).
2. Check existing issues and pull requests to avoid duplicate work.
3. For substantial changes, open an issue or proposal before implementation.
4. Confirm the target environment. Do not use production resources for development or tests.

## Pull requests

A useful pull request should:

- Explain the problem and intended behavior.
- Keep the change focused.
- Include tests for changed behavior where practical.
- Update documentation when setup, behavior, configuration, or operations change.
- Identify database migrations and compatibility impact.
- State what was tested and where.
- Disclose known limitations and follow-up work.

## Code and security

- Never commit secrets, credentials, personal data, or production exports.
- Validate untrusted input on the server.
- Enforce server-side authorization for privileged and customer-specific actions.
- Avoid logging authentication tokens or sensitive customer information.
- Use ordered database migrations. Do not edit an applied migration without an explicit migration strategy.
- Do not claim a feature is complete based only on its visual interface.

## Testing

Use commands defined by the current repository configuration. If commands are undocumented, inspect package scripts and CI workflows instead of guessing. Include exact commands and outcomes in the pull request.

## Review and release

Review correctness, security, tests, migration impact, and documentation before merging. Deployment is separate and must follow the release gates for the target environment.
