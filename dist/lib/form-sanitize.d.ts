/**
 * Safely serializes a value into a JSON string while excluding
 * property keys associated with prototype pollution.
 *
 * @param value The value to serialize.
 * @returns The serialized JSON string, or an empty string if
 * serialization fails or produces no result.
 */
export declare function safeJsonStringify(value: any): string;
/**
 * Safely parses a JSON string while excluding
 * property keys associated with prototype pollution.
 *
 * @param json The JSON string to parse.
 * @returns The parsed value, or undefined if parsing fails.
 */
export declare function safeJsonParse<T = unknown>(json: string): T | undefined;
/**
 * Normalizes a form payload for network transmission by removing
 * potentially unsafe property keys and converting unsupported values
 * into transport-compatible primitive representations.
 *
 * Processing rules:
 * - Removes top-level property keys associated with prototype pollution.
 * - Removes function and symbol values.
 * - Converts objects and arrays into JSON strings.
 * - Converts BigInt values into decimal strings.
 * - Replaces non-finite numbers with null.
 * - Optionally removes unsupported ASCII control characters from
 *   top-level string values.
 *
 * Only enumerable own string-keyed properties are processed.
 * Nested objects are serialized rather than recursively sanitized.
 *
 * @remarks
 * This function mutates the supplied object in place.
 * It provides payload normalization and basic defensive filtering,
 * but does not replace server-side validation or security controls.
 *
 * @param obj The form payload to normalize.
 * @param sanitize Whether to remove unsupported ASCII control
 * characters from string values. Defaults to false.
 * @returns The original object after normalization, allowing chaining.
 */
export declare function normalizeFormPayload(obj: Record<string, any>, sanitize?: boolean): Record<string, any>;
