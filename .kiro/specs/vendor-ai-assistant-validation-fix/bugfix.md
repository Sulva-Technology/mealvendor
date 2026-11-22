# Bugfix Requirements Document

## Introduction

The vendor AI assistant is failing to process natural language commands due to overly strict response validation. When users issue commands like "add jollof rice to the list of foods I sell" or respond with simple affirmatives like "yes", the system returns AI_RESPONSE_INVALID errors. This prevents vendors from using the AI assistant effectively, as the AI model's responses don't always match the rigid Zod schema expectations, and error handling doesn't distinguish between parsing failures versus validation failures.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the AI model returns JSON that doesn't strictly match the responseSchema (e.g., missing required fields, extra fields, or type mismatches) THEN the system throws a validation error and returns AI_RESPONSE_INVALID to the user

1.2 WHEN the AI model's response cannot be parsed by the modelJson() function (e.g., malformed JSON, unexpected markdown formatting) THEN the system throws a parsing error and returns AI_RESPONSE_INVALID to the user

1.3 WHEN either parsing or validation fails THEN the error handling catches both types of errors in a single catch block, making it impossible to distinguish between parsing failures and validation failures for debugging

1.4 WHEN the AI model returns a valid conversational response (e.g., asking for clarification) instead of a structured proposal THEN the system rejects the response as AI_RESPONSE_INVALID rather than handling conversational responses appropriately

### Expected Behavior (Correct)

2.1 WHEN the AI model returns JSON with minor structural issues (e.g., missing optional fields, additional unknown fields) THEN the system SHALL use permissive parsing to extract valid data and proceed with the request

2.2 WHEN the AI model's response cannot be parsed as JSON THEN the system SHALL return a specific parsing error message that helps diagnose the root cause (e.g., "AI returned non-JSON response")

2.3 WHEN validation fails against the responseSchema THEN the system SHALL log detailed validation errors (including which fields failed and why) and return a helpful error message to the user

2.4 WHEN the AI model returns a conversational response (e.g., questions, clarifications) instead of proposals THEN the system SHALL detect this case and either handle it appropriately or provide clear feedback to the user about the missing structured response

2.5 WHEN the system prompt is sent to the AI model THEN it SHALL provide clear, explicit examples of the expected JSON format to improve the AI's adherence to the schema

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the AI model returns a valid, well-formed response that matches the responseSchema THEN the system SHALL CONTINUE TO successfully parse, validate, and return the response to the frontend

3.2 WHEN security checks fail (CSRF, authentication) THEN the system SHALL CONTINUE TO reject requests with appropriate error codes (CSRF_REJECTED, UNAUTHENTICATED)

3.3 WHEN the OpenRouter API request fails or returns an error THEN the system SHALL CONTINUE TO return AI_PROVIDER_ERROR with proper error handling

3.4 WHEN proposal types are validated (price_update, inventory_set, inventory_adjust, menu_create, menu_update, menu_status) THEN the discriminated union validation SHALL CONTINUE TO work correctly for well-formed proposals
