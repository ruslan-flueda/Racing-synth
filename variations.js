export const banks = [
  ["Пульс","Металл","Брейк"],
  ["Мотор","Саб","Октавы"],
  ["Импульс","Стекло","Арпеджио"],
  ["Клавиши","Облако","Перебор"]
];

// Baselines belong to each section. Recorded gestures are sparse beat-aligned events.
export function variationState(names, stored = {}) {
  const valid = value => Number.isInteger(value) && value >= 0 && value < 3;
  const base = names.map((_, phase) => banks.map((_, voice) => {
    const value = stored.base?.[phase]?.[voice];
    return valid(value) ? value : 0;
  }));
  const takes = names.map((_, phase) => banks.map((_, voice) =>
    Object.fromEntries(Object.entries(stored.takes?.[phase]?.[voice] || {}).filter(
      ([step, value]) => /^\d+$/.test(step) && Number(step)%4===0 && valid(value)
    ))
  ));
  function at(phase, step) {
    return banks.map((_, voice) => {
      let value = base[phase][voice];
      for (const [tick, variant] of Object.entries(takes[phase][voice])) {
        if (Number(tick) > step) break;
        value = variant;
      }
      return value;
    });
  }
  return { base, takes, at };
}
