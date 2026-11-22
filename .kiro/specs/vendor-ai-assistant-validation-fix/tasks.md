# Implementation Plan

## Overview

This task list implements the bugfix for vendor AI assistant validation issues. The workflow follows the exploratory bugfix methodology:
1. **Explore** - Write property-based test BEFORE fix to understand the bug (Bug Condition)
2. **Preserve** - Write property-based tests for non-buggy behavior (Preservation Requirements)
3. **Implement** - Apply the fix with understanding from exploration
4. **Validate** - Verify fix works and doesn't break anything

The fix addresses overly strict validation that rejects legitimate AI responses with minor schema deviations, implements permissive parsing, separates error handling for parsing vs validation failures, and enhances the system prompt with explicit JSON examples.

## Tasks

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Permissive Validation for AI Responses with Schema Deviations
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate overly strict validation rejects legitimate AI responses
  - **Scoped PBT Approach**: Scope the property to concrete failing cases - AI responses with extra fields, missing optional fields, and markdown-wrapped JSON
  - Test implementation details from Bug Condition in design:
    - Test Case 1: AI response with valid structure plus unknown fields `{"summary":"...", "proposals":[], "unknown":"value"}`
    - Test Case 2: AI response without `assumptions` field `{"summary":"...", "proposals":[]}`
    - Test Case 3: AI response with markdown code fences that `modelJson()` can't strip
    - Test Case 4: AI response with conversational content but empty proposals
  - The test assertions should match the Expected Behavior Properties from design (Requirements 2.1, 2.2, 2.3)
  - Run test on UNFIXED code in `src/app/api/ai/vendor-assistant/route.ts`
  - **EXPECTED OUTCOME**: Test FAILS (this is correct - it proves the bug exists)
  - Document counterexamples found:
    - Which responses are rejected that should be accepted
    - Whether parsing errors vs validation errors can be distinguished
    - Whether error messages are helpful for debugging
  - Mark task complete when test is written, run, and failure is documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Valid Response Handling and Security Checks
  - **IMPORTANT**: Follow observation-first methodology
  - Observe behavior on UNFIXED code for non-buggy inputs:
    - Observe: Well-formed AI responses matching responseSchema are accepted and returned to frontend
    - Observe: CSRF validation via `isForeignOrigin()` rejects cross-origin requests
    - Observe: Authentication checks reject requests without proper cookies
    - Observe: OpenRouter API errors return AI_PROVIDER_ERROR
    - Observe: Discriminated union validation enforces type-specific fields for proposals
  - Write property-based tests capturing observed behavior patterns from Preservation Requirements:
    - Property test 1: For all well-formed AI responses with valid schema, system accepts and returns to frontend
    - Property test 2: For all requests failing security checks (CSRF, auth), system rejects with appropriate error codes
    - Property test 3: For all OpenRouter API failures, system returns AI_PROVIDER_ERROR
    - Property test 4: For all valid proposal types in discriminated union, validation enforces correct fields
  - Property-based testing generates many test cases for stronger guarantees
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 3. Fix for vendor AI assistant validation issues

  - [x] 3.1 Add permissive parsing to Zod schemas
    - Modify `responseSchema` in `src/app/api/ai/vendor-assistant/route.ts` to use `.passthrough()`
    - Apply `.passthrough()` to allow unknown fields while validating required fields
    - If applicable, add `.passthrough()` to individual objects in `proposalSchema` discriminated union
    - Ensure `assumptions` array defaults correctly with `.default([])`
    - _Bug_Condition: isBugCondition(input) where AI responses have minor schema deviations or extra fields_
    - _Expected_Behavior: Permissive parsing accepts valid required fields while allowing unknown fields (Requirements 2.1)_
    - _Preservation: Valid response handling and discriminated union validation must remain unchanged (Requirements 3.1, 3.4)_
    - _Requirements: 1.1, 2.1, 3.1, 3.4_

  - [x] 3.2 Separate parsing and validation error handling
    - Replace `responseSchema.parse()` with `responseSchema.safeParse()` for structured error information
    - Wrap `modelJson(content)` in separate try-catch to catch JSON parsing errors specifically
    - Log parsing errors: `console.error('Failed to parse AI response as JSON', error)`
    - Check `parsed.success` before accessing `parsed.data` from safeParse
    - Log validation errors with details: `console.error('AI response validation failed', parsed.error.format())`
    - Return specific error messages based on failure type (parsing vs validation)
    - _Bug_Condition: isBugCondition(input) where parsing or validation fails but error type is unclear_
    - _Expected_Behavior: Separate error handling distinguishes parsing from validation failures (Requirements 2.2, 2.3)_
    - _Preservation: OpenRouter API error handling must remain unchanged (Requirement 3.3)_
    - _Requirements: 1.2, 1.3, 2.2, 2.3, 3.3_

  - [x] 3.3 Enhance system prompt with JSON examples
    - Add concrete JSON examples to system prompt in the POST handler
    - Include example for price_update: `{"type":"price_update","menuItemId":"abc123","priceKobo":15000,"reason":"Customer requested"}`
    - Include example for full response: `{"summary":"I will update the price","assumptions":[],"proposals":[{"type":"price_update",...}]}`
    - Add explicit instruction: "Return ONLY a JSON object with this exact structure"
    - _Bug_Condition: isBugCondition(input) where AI model doesn't understand expected format_
    - _Expected_Behavior: Clear system prompt improves AI adherence to schema (Requirements 2.5)_
    - _Preservation: Request validation via requestSchema continues to work (implied)_
    - _Requirements: 1.4, 2.5_

  - [x] 3.4 Improve error response messages
    - Add specific parsing error message: "The assistant returned a malformed response. Please try rephrasing your request."
    - Add specific validation error message: "The assistant's response didn't match the expected format. Please try again."
    - Include information about conversational responses when proposals array is empty
    - Ensure error codes remain consistent for existing error types
    - _Bug_Condition: isBugCondition(input) where error messages don't help diagnose issues_
    - _Expected_Behavior: Specific error messages help users and developers diagnose problems (Requirements 2.2, 2.3, 2.4)_
    - _Preservation: Security check error codes must remain unchanged (Requirement 3.2)_
    - _Requirements: 1.2, 1.3, 1.4, 2.2, 2.3, 2.4, 3.2_

  - [x] 3.5 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Permissive Validation for AI Responses with Schema Deviations
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - The test from task 1 encodes the expected behavior
    - When this test passes, it confirms the expected behavior is satisfied
    - Run bug condition exploration test from step 1
    - **EXPECTED OUTCOME**: Test PASSES (confirms bug is fixed)
    - Verify all test cases now pass:
      - AI responses with extra fields are accepted
      - AI responses without optional `assumptions` field are accepted
      - Parsing errors are caught and logged separately
      - Validation errors are caught and logged with details
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 3.6 Verify preservation tests still pass
    - **Property 2: Preservation** - Valid Response Handling and Security Checks
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run preservation property tests from step 2
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Confirm all preservation tests still pass after fix:
      - Well-formed AI responses are still accepted and returned correctly
      - CSRF validation still rejects cross-origin requests
      - Authentication checks still reject unauthenticated requests
      - OpenRouter API errors still return AI_PROVIDER_ERROR
      - Discriminated union validation still enforces type-specific fields

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Task Dependency Graph

```mermaid
graph TD
    A[1. Write bug condition exploration test] --> B[2. Write preservation property tests]
    B --> C[3. Fix for vendor AI assistant validation issues]
    C --> D[3.1 Add permissive parsing to Zod schemas]
    C --> E[3.2 Separate parsing and validation error handling]
    C --> F[3.3 Enhance system prompt with JSON examples]
    C --> G[3.4 Improve error response messages]
    D --> H[3.5 Verify bug condition exploration test now passes]
    E --> H
    F --> H
    G --> H
    H --> I[3.6 Verify preservation tests still pass]
    I --> J[4. Checkpoint - Ensure all tests pass]
```

```json
{
  "waves": [
    {
      "name": "Wave 1: Exploration",
      "tasks": ["1"]
    },
    {
      "name": "Wave 2: Preservation",
      "tasks": ["2"]
    },
    {
      "name": "Wave 3: Implementation",
      "tasks": ["3.1", "3.2", "3.3", "3.4"]
    },
    {
      "name": "Wave 4: Verification",
      "tasks": ["3.5", "3.6"]
    },
    {
      "name": "Wave 5: Checkpoint",
      "tasks": ["4"]
    }
  ]
}
```

**Dependencies:**
- Task 1 (exploration test) must complete before Task 2 (preservation tests)
- Task 2 (preservation tests) must complete before Task 3 (implementation)
- Tasks 3.1-3.4 (implementation sub-tasks) can be done in parallel or sequentially
- All implementation sub-tasks (3.1-3.4) must complete before Task 3.5 (verify exploration test)
- Task 3.5 (verify exploration test) must complete before Task 3.6 (verify preservation tests)
- Task 3.6 (verify preservation tests) must complete before Task 4 (checkpoint)

## Notes

- **Property-Based Testing**: Tasks 1 and 2 use property-based tests (PBT) to validate bug condition and preservation requirements. The **Property N:** format enables hover status tracking.
- **Exploration Test Expected to Fail**: Task 1's exploration test MUST fail on unfixed code - this proves the bug exists. Do not attempt to "fix" the failing test.
- **Observation-First Methodology**: Task 2 requires observing behavior on UNFIXED code first, then writing tests that capture that observed behavior.
- **Test File Location**: Create test files in `src/app/api/ai/vendor-assistant/__tests__/` or similar location appropriate for the project's test structure.
- **Run Tests Before Fix**: Ensure tasks 1 and 2 are completed and tests are run on unfixed code BEFORE starting task 3.
- **File to Modify**: All implementation changes are in `src/app/api/ai/vendor-assistant/route.ts`
