# Phase 1.6: Shared Packages and Contracts (as sent by user)

Goal: frontend, backend, and worker communicate through stable contracts.

## 1.6.1 Shared type package

User DTO; Workspace DTO; Project DTO; API error schema; Pagination schema; Identifier types; Timestamp conventions.

## 1.6.2 Validation schemas

Use Zod for runtime validation where appropriate.

## 1.6.3 API contract generation

Set up OpenAPI generation and a typed client workflow. Avoid maintaining duplicate manually written API interfaces.

## 1.6.4 Shared utilities

Only necessary utilities: date formatting; ID validation; error helpers; safe serialization.

## 1.6.5 Package dependency rules

Document which packages may import from others.

## Acceptance gate

A shared contract change produces consistent frontend and backend types, and incompatible changes fail validation or type checking.
