import type { ModuleManifest } from '@saas/shared';

/**
 * Marca un módulo con todas sus dependencias, o lo desmarca junto con los
 * módulos que dependen de él. Así un plan nunca queda con dependencias rotas.
 * Los módulos core no se guardan en la selección (siempre están incluidos).
 */
export function toggleModuleSelection(
  catalog: ModuleManifest[],
  selected: string[],
  code: string,
  checked: boolean,
): string[] {
  const byCode = new Map(catalog.map((module) => [module.code, module]));
  const next = new Set(selected);

  if (checked) {
    const stack = [code];
    while (stack.length > 0) {
      const current = stack.pop()!;
      const module = byCode.get(current);
      if (!module || module.isCore || next.has(current)) continue;
      next.add(current);
      stack.push(...module.dependsOn);
    }
  } else {
    const stack = [code];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (!next.delete(current)) continue;
      stack.push(
        ...catalog.filter((module) => module.dependsOn.includes(current)).map((module) => module.code),
      );
    }
  }

  return [...next];
}

/** Módulos que se agregarían o quitarían en cascada al cambiar `code`. */
export function cascadeOf(
  catalog: ModuleManifest[],
  selected: string[],
  code: string,
  checked: boolean,
): string[] {
  const after = new Set(toggleModuleSelection(catalog, selected, code, checked));
  const before = new Set(selected);
  return checked
    ? [...after].filter((item) => !before.has(item) && item !== code)
    : [...before].filter((item) => !after.has(item) && item !== code);
}
