# Security policy

SW4G is under development. Security reports should be handled responsibly.

## Reporting a vulnerability

Do not publish exploitable details, credentials, personal data, or attack instructions in a public issue.

Use GitHub's private vulnerability reporting feature for this repository if enabled. Otherwise, contact the repository maintainer through a private channel already published by the project. Include a concise description, potential impact, safe reproduction steps in a non-production environment, and relevant logs with secrets and personal data removed.

Do not test systems or accounts that you do not own or have explicit permission to test.

## Secrets and customer data

- Never commit bot tokens, API keys, passwords, private keys, session cookies, or database credentials.
- If a secret is exposed, revoke or rotate it and review relevant access logs.
- Do not store real customer data in test fixtures or public issue attachments.
- Keep production and staging credentials separate.

## Security expectations

- Validate Telegram Web App authentication data on the server.
- Apply authorization checks to every privileged operation.
- Validate and constrain user input.
- Protect payment and order state transitions against forged requests and replay.
- Avoid exposing internal errors, credentials, or sensitive customer data in API responses and logs.
- Review dependencies and deployment configuration before release.

This policy does not promise a response time or imply that the project has completed a formal security audit. Production readiness requires a separate security review.
