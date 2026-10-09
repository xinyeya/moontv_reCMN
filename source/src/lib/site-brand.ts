// Normalize historical defaults while preserving a genuinely custom site name.
export function displaySiteName(value?: string): string {
  const name = value?.trim();
  return !name || /^(moon\s*tv|maoying)$/i.test(name) ? '猫影' : name;
}
