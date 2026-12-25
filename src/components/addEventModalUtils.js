export function readLatestFieldValue(field, fallbackValue) {
  return typeof field?.value === 'string' ? field.value : fallbackValue;
}
