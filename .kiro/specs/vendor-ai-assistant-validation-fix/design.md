# Vendor AI Assistant Validation Fix - Bugfix Design

## Overview

The vendor AI assistant is currently failing to process many legitimate user commands due to overly strict validation that rejects responses with minor schema deviations, conversational responses, or parsing issues. The fix will implement permissive parsing with .passthrough() on Zod schemas, separate error handling for parsing vs validation failures, improved system prompts with explicit JSON examples, and better handling of conversational AI responses. This approach maintains security and correctness while allowing the AI assistant to handle natural language commands more gracefully.

## Glossary

- **Bug_Condition (C)**: The condition that triggers validation failures - when AI responses have minor schema deviations, parsing issues, or conversational content
- **Property (P)**: The desired behavior - graceful handling of AI responses through permissive parsing, clear error messages, and appropriate handling of conversational responses
- **Preservation**: Existing security checks (CSRF, authentication), proper handling of valid responses, and discriminated union validation must remain unchanged
- **responseSchema**: The Zod schema in `src/app/api/ai/vendor-assistant/route.ts` that validates AI model responses
- **proposalSchema**: The discriminated union schema that validates individual proposal objects
- **modelJson()**: The function that parses the AI model's string response into a JSON object
- **permissive parsing**: Using Zod's `.passthrough()` method to allow unknown fields while still validating required fields

## Bug Details

### Bug Condition

The bug manifests when the AI model returns responses that don't strictly conform to the expected schema structure. The validation logic uses strict parsing (default Zod behavior strips unknown fields and fails on missing required fields) and catches all errors in a single block, making it impossible to distinguish between different failure types.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type AIModelResponse (string)
  OUTPUT: boolean
  
  LET parsed = attemptJsonParse(input)
  LET validated = attemptSchemaValidation(parsed, responseSchema)
  
  RETURN (parsed.success AND NOT validated.success)  // Valid JSON but schema mismatch
         OR (NOT parsed.success)                      // Malformed JSON
         OR (isConversationalResponse(parsed) AND NOT hasProposals(parsed))  // Conversational without structure
END FUNCTION
```

### Examples

- **Minor Schema Deviation**: AI returns `{"summary": "I'll help", "proposals": [], "extra_field": "value"}` → System rejects with AI_RESPONSE_INVALID instead of accepting the valid fields
- **Missing Optional Field**: AI returns `{"summary": "Processing request", "proposals": []}` without `assumptions` array → System rejects instead of defaulting to empty array
- **Parsing Error**: AI returns response with markdown formatting that `modelJson()` can't strip → System returns generic AI_RESPONSE_INVALID without indicating it's a parsing issue
- **Conversational Response**: AI returns `{"summary": "What category should this item be in?", "assumptions": ["Need to know category"], "proposals": []}` → System accepts but doesn't signal to frontend that clarification is needed
- **Edge Case - Valid Response**: AI returns `{"summary": "Updated price", "assumptions": [], "proposals": [{"type": "price_update", "menuItemId": "123", "priceKobo": 50000, "reason": "As requested"}]}` → Should process successfully (this is the expected behavior)

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Security checks (CSRF validation via `isForeignOrigin()`, authentication via cookie presence) must continue to work exactly as before
- Valid, well-formed AI responses that match the schema must continue to be accepted and returned to the frontend
- The discriminated union validation for proposal types must continue to enforce type-specific field requirements
- OpenRouter API error handling must remain unchanged
- Request validation via `requestSchema` must continue to work as before

**Scope:**
All inputs that do NOT involve AI response parsing and validation should be completely unaffected by this fix. This includes:
- Request validation (the incoming command and context from the frontend)
- Security checks (CSRF, authentication, API key validation)
- OpenRouter API communication
- Downstream proposal execution (handled by frontend)

## Hypothesized Root Cause

Based on the bug description and code analysis, the most likely issues are:

1. **Strict Zod Parsing**: The default Zod `.parse()` method strips unknown fields and fails on missing required fields that have defaults, rather than using `.passthrough()` for permissive parsing
   - `responseSchema` doesn't use `.passthrough()` to allow extra fields
   - Missing `assumptions` array causes rejection even though it has `.default([])`

2. **Combined Error Handling**: The single catch block handles both parsing errors (from `modelJson()`) and validation errors (from `responseSchema.parse()`) identically
   - Parsing failures (malformed JSON) are indistinguishable from validation failures (wrong schema)
   - Error logs don't provide enough context to debug which stage failed

3. **Insufficient System Prompt**: The system prompt doesn't provide concrete examples of the expected JSON structure
   - AI model may not understand the exact format required
   - No examples of valid proposal objects with all required fields

4. **No Conversational Response Handling**: The code doesn't distinguish between structured proposals and conversational responses
   - Empty `proposals` arrays might indicate a question from the AI
   - Frontend receives the same response format whether AI is proposing actions or asking questions

## Correctness Properties

Property 1: Bug Condition - Permissive Validation

_For any_ AI response where the JSON is parseable and contains the required fields (summary, proposals) with valid types, the fixed validation SHALL accept the response even if it contains additional unknown fields or has minor formatting issues, allowing the vendor to proceed with their command.

**Validates: Requirements 2.1, 2.2, 2.3**

Property 2: Preservation - Valid Response Handling

_For any_ AI response that is well-formed and strictly matches the responseSchema (has summary, optional assumptions, proposals array with valid discriminated union objects), the fixed code SHALL produce exactly the same behavior as the original code, successfully parsing, validating, and returning the response to the frontend.

**Validates: Requirements 3.1, 3.4**

Property 3: Preservation - Security and Error Handling

_For any_ request that fails security checks (CSRF, authentication) or encounters OpenRouter API errors, the fixed code SHALL produce exactly the same error responses and status codes as the original code.

**Validates: Requirements 3.2, 3.3**

## Fix Implementation

### Changes Required

Assuming our root cause analysis is correct:

**File**: `src/app/api/ai/vendor-assistant/route.ts`

**Function**: `POST` (the main request handler)

**Specific Changes**:

1. **Add Permissive Parsing to Schemas**: Modify `responseSchema` and `proposalSchema` to use `.passthrough()`
   - Change: `const responseSchema = z.object({ ... }).passthrough()`
   - Change: `const proposalSchema = z.discriminatedUnion('type', [...]).passthrough()` (if Zod supports it on discriminated unions, otherwise apply to individual objects)
   - This allows unknown fields while still validating required fields

2. **Separate Parsing and Validation Error Handling**: Split the try-catch to distinguish between JSON parsing failures and schema validation failures
   - Wrap `modelJson(content)` in its own try-catch to catch JSON parsing errors
   - Log parsing errors with `console.error('Failed to parse AI response as JSON', error)`
   - Return specific error: `AI_RESPONSE_PARSE_ERROR` or keep `AI_RESPONSE_INVALID` but with a more specific message
   - Wrap `responseSchema.parse()` separately to catch validation errors
   - Use Zod's `.safeParse()` instead of `.parse()` to get structured error information
   - Log validation errors with details: `console.error('AI response validation failed', parsed.error.format())`

3. **Enhance System Prompt with Examples**: Add concrete JSON examples to the system prompt
   - Add example for price update: `Example price_update: {"type":"price_update","menuItemId":"abc123","priceKobo":15000,"reason":"Customer requested"}`
   - Add example for full response: `Example response: {"summary":"I will update the price","assumptions":[],"proposals":[{"type":"price_update",...}]}`
   - Make the instruction more explicit: "Return ONLY a JSON object with this exact structure"

4. **Improve Error Response Messages**: Provide more specific error messages based on failure type
   - Parsing error message: "The assistant returned a malformed response. Please try rephrasing your request."
   - Validation error message: "The assistant's response didn't match the expected format. Please try again." (with logged details for debugging)
   - Include information about conversational responses if proposals array is empty

5. **Add Safeguards for Zod `.safeParse()`**: Replace `.parse()` with `.safeParse()` for responseSchema validation
   - Check `parsed.success` before accessing `parsed.data`
   - Handle `parsed.error` to log detailed validation issues
   - Return appropriate error response with code and message

## Testing Strategy

### Validation Approach

The testing strategy follows a two-phase approach: first, surface counterexamples that demonstrate the bug on unfixed code, then verify the fix works correctly and preserves existing behavior.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix. Confirm or refute the root cause analysis. If we refute, we will need to re-hypothesize.

**Test Plan**: Write tests that simulate AI responses with schema deviations, parsing issues, and conversational content. Run these tests on the UNFIXED code to observe failures and understand the root cause.

**Test Cases**:
1. **Extra Fields Test**: Send AI response with valid structure plus unknown fields `{"summary":"...", "proposals":[], "unknown":"value"}` (will fail on unfixed code due to strict parsing)
2. **Missing Assumptions Test**: Send AI response without `assumptions` field `{"summary":"...", "proposals":[]}` (may fail on unfixed code even though it has a default)
3. **Markdown Wrapped JSON Test**: Send AI response with markdown code fences that `modelJson()` can't strip `\`\`\`typescript\n{...}\n\`\`\`` (will fail on unfixed code)
4. **Conversational Response Test**: Send AI response with empty proposals but clarifying questions `{"summary":"What category?", "assumptions":["Need category"], "proposals":[]}` (will succeed on unfixed code but doesn't signal clarification needed)

**Expected Counterexamples**:
- Responses with extra fields are rejected with AI_RESPONSE_INVALID
- Responses with minor deviations are rejected rather than gracefully handled
- Possible causes: strict Zod parsing, combined error handling, insufficient prompt guidance

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed function produces the expected behavior.

**Pseudocode:**
```
FOR ALL aiResponse WHERE isBugCondition(aiResponse) DO
  result := POST_fixed(createRequest(aiResponse))
  ASSERT expectedBehavior(result)
    // result.status is 200 if parseable with required fields
    // result.data contains summary and proposals
    // Parsing errors return specific error codes
    // Validation errors are logged with details
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed function produces the same result as the original function.

**Pseudocode:**
```
FOR ALL request WHERE NOT isBugCondition(request) DO
  ASSERT POST_original(request) = POST_fixed(request)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs

**Test Plan**: Observe behavior on UNFIXED code first for valid responses, security checks, and API errors, then write property-based tests capturing that behavior.

**Test Cases**:
1. **Valid Response Preservation**: Observe that well-formed AI responses are accepted on unfixed code, then write test to verify this continues after fix
2. **CSRF Preservation**: Observe that cross-origin requests are rejected on unfixed code, then write test to verify this continues after fix
3. **Authentication Preservation**: Observe that unauthenticated requests are rejected on unfixed code, then write test to verify this continues after fix
4. **OpenRouter Error Preservation**: Observe that OpenRouter API failures return AI_PROVIDER_ERROR on unfixed code, then write test to verify this continues after fix

### Unit Tests

- Test `modelJson()` with various markdown formats (with/without language specifier, extra whitespace)
- Test `responseSchema.safeParse()` with valid and invalid response objects
- Test error handling for parsing vs validation failures
- Test that `.passthrough()` allows extra fields while validating required fields
- Test that discriminated union validation still works correctly for proposal types

### Property-Based Tests

- Generate random valid AI responses (conforming to schema) and verify they're accepted
- Generate random valid responses with extra unknown fields and verify they're accepted after fix
- Generate random security scenarios (with/without CSRF, with/without auth) and verify preservation
- Generate random OpenRouter error scenarios and verify error handling is preserved

### Integration Tests

- Test full flow: send request → receive AI response with extra fields → verify acceptance
- Test full flow: send request → receive malformed JSON → verify specific parsing error
- Test full flow: send request → receive validation failure → verify logged details
- Test that valid requests continue to work end-to-end after fix
- Test that security checks continue to reject invalid requests after fix
