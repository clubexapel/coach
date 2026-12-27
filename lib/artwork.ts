async function localAsset(file: string) {
  const response = await fetch(new URL('/brand/' + file, location.href));
  if (!response.ok) throw new Error('Missing XC asset');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let data = '';
  for (const byte of bytes) data += String.fromCharCode(byte);
  return btoa(data);
}

export async function artwork() {
  const [mascot, heading, text, bold] = await Promise.all([
    localAsset('cavalo.webp'), localAsset('Fraunces_700Bold.woff'),
    localAsset('DMSans_400Regular.woff'), localAsset('DMSans_700Bold.woff'),
  ]);
  return { mascot, heading, text, bold };
}
