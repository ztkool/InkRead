export function pathContains(parentPath: string, childPath: string): boolean {
  if (parentPath === childPath) {
    return true;
  }
  const separator = parentPath.includes('\\') ? '\\' : '/';
  const prefix = parentPath.endsWith(separator) ? parentPath : `${parentPath}${separator}`;
  return childPath.startsWith(prefix);
}

export function directoryOf(filePath: string): string {
  const trimmed = filePath.replace(/[\\/]+$/, '');
  const separatorIndex = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (separatorIndex < 0) {
    return '';
  }
  if (separatorIndex === 2 && trimmed[1] === ':') {
    return trimmed.slice(0, 3);
  }
  return trimmed.slice(0, separatorIndex) || trimmed.slice(0, 1);
}

export function baseNameOf(filePath: string): string {
  const trimmed = filePath.replace(/[\\/]+$/, '');
  const separatorIndex = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return separatorIndex >= 0 ? trimmed.slice(separatorIndex + 1) : trimmed;
}

export function remapPath(currentPath: string, fromPath: string, toPath: string): string | null {
  if (currentPath === fromPath) {
    return toPath;
  }
  const separator = fromPath.includes('\\') ? '\\' : '/';
  const prefix = fromPath.endsWith(separator) ? fromPath : `${fromPath}${separator}`;
  if (!currentPath.startsWith(prefix)) {
    return null;
  }
  return `${toPath}${currentPath.slice(fromPath.length)}`;
}
