# Authentication Architecture

## Purpose

This document describes the authentication mechanisms used in the WearHouse backend.

It explains how user authentication is handled and how authentication integrates with backend services.

This document is **explanatory** and does not define authoritative API contracts or schema structures.

Authoritative definitions are located in:

- docs/canonical/api_contract.md
- docs/canonical/service_spec.md
- docs/canonical/canonical_data_schema.md

If conflicts occur, canonical specifications always take precedence.

---

# Authentication Overview

Authentication ensures that users accessing the WearHouse platform are properly identified and authorized.

Authentication responsibilities include:

- verifying user identity
- issuing authentication tokens
- validating tokens on protected requests
- enforcing access control for backend APIs

The backend authentication system operates as an internal authentication module within the canonical User Service boundary.

For Auth/Profile v1 credential storage:

- the canonical `User.password_hash` field stores authentication credentials
- `password_hash` is internal-only
- plaintext passwords must never be persisted
- submitted passwords must be transformed into secure password hashes before persistence
- login verifies the submitted password against stored `password_hash`

For Auth/Profile v1, the safe implementation order is:

1. `GET /users/me`
2. `PATCH /users/me`
3. `POST /auth/signup`
4. `POST /auth/login`
5. `POST /auth/refresh`

---

# Authentication Flow

The typical authentication flow includes the following steps.

1. A user submits login credentials through the client application.

2. The backend validates the credentials.

3. If authentication succeeds, the backend issues an authentication token.

4. The client includes the token in subsequent API requests.

5. Backend services validate the token before processing protected requests.

If authentication fails, an error response is returned following the canonical API contract.

---

# Authentication Tokens

Authentication tokens represent the authenticated identity of a user.

Tokens may include information such as:

- user identifier
- token expiration time
- token type
- authentication metadata

The exact token structure and request/response formats are defined in:

docs/canonical/api_contract.md

Implementation may use mechanisms such as JSON Web Tokens (JWT) or similar token-based systems.

Access tokens must follow the authentication flows defined in the canonical API contract.

However, the authoritative API behavior must always follow canonical API specifications.

For Auth/Profile v1:

- successful login returns both `access_token` and `refresh_token`
- successful refresh returns a new `access_token` only
- refresh tokens have a 30-day lifetime from issuance
- refresh tokens may be reused until expiry
- refresh-token rotation is out of scope for Auth/Profile v1
- refresh remains stateless in v1 and does not require refresh-token persistence

---

# Token Validation

Backend services validate tokens for protected endpoints.

Token validation responsibilities include:

- verifying token integrity
- confirming token expiration
- resolving the associated user identity

If validation fails, the backend must reject the request.

Authentication failures must follow the error response format defined in the canonical API contract.

Canonical protected-endpoint token failure mapping is:

- missing bearer token -> `AUTH_UNAUTHORIZED`
- malformed bearer token -> `AUTH_TOKEN_INVALID`
- expired access token -> `AUTH_TOKEN_EXPIRED`
- otherwise invalid access token -> `AUTH_TOKEN_INVALID`

---

# Authenticated User Context

Protected endpoints derive the authenticated user context from the validated bearer token.

The resolved authenticated user identifier is the authoritative source for:

- `author_user_id` on community post creation
- `user_id` on comment creation
- ownership checks on protected resources
- visibility filtering for user-scoped and restricted content

If the backend cannot resolve a valid authenticated user from the bearer token, the request must be rejected before domain logic executes.

This confirms that authenticated Community API operations rely on bearer-token validation and canonical user identity resolution, not client-supplied user identifiers.

---

# Protected Endpoints

Certain API endpoints require authenticated access.

Examples include operations related to:

- user profile updates
- clothing management
- outfit creation
- recommendation requests
- community content creation
- marketplace interactions

Protected endpoint definitions are authoritative in:

docs/canonical/api_contract.md

Backend services must enforce authentication checks before processing these requests.

---

# Authorization Responsibilities

Authentication verifies identity.

Authorization determines whether a user is allowed to perform an operation.

Backend services must enforce authorization rules such as:

- verifying ownership of domain entities
- validating permissions for domain operations
- preventing unauthorized modifications

Authorization logic is implemented within domain services.

---

# Token Storage on Clients

Clients are responsible for storing authentication tokens securely.

Typical responsibilities include:

- storing tokens in secure storage
- including tokens in authenticated requests
- removing tokens when users log out

Clients must never expose authentication credentials or tokens in insecure environments.

---

# Authentication Error Handling

Authentication failures may occur due to:

- invalid credentials
- expired tokens
- missing tokens
- malformed authentication headers

Error responses must follow the canonical API error response structure defined in:

docs/canonical/api_contract.md

Backend services must not define alternative error formats.

For Auth/Profile v1:

- invalid login credentials -> `AUTH_INVALID_CREDENTIALS`
- malformed, invalid, or expired refresh token -> `AUTH_REFRESH_TOKEN_INVALID`
- duplicate signup email -> `USER_EMAIL_ALREADY_EXISTS`
- duplicate signup username -> `USER_USERNAME_ALREADY_EXISTS`
- invalid signup payloads, including password-rule failures -> `INVALID_REQUEST`

---

# Security Considerations

Authentication must be implemented with security best practices.

Important considerations include:

- protecting user credentials
- storing passwords only as secure hashes
- enforcing secure token validation
- preventing unauthorized access to protected endpoints
- ensuring authentication checks occur before domain operations

Sensitive operations must always be validated by backend services.

---

# Relationship to Other Backend Documents

This document explains authentication mechanisms used by backend services.

Related backend documents include:

- backend_architecture.md
- service_modules.md
- security_architecture.md
- error_handling.md

These documents describe additional backend architecture and security rules.

---

# Summary

The WearHouse authentication architecture follows these principles:

- authentication verifies user identity
- authorization enforces domain-level access rules
- authentication tokens identify authenticated users
- backend services validate tokens before processing protected requests
- canonical API contracts define authoritative authentication behavior

These principles ensure secure and consistent authentication across the platform.
