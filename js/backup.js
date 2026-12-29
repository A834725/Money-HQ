// Optional password-protected exports. The passphrase and key never enter
// local storage. The version fixes algorithm parameters for interoperable reads.
const format = 'money-hq-protected-v1';
const encoder = new TextEncoder();
const context = encoder.encode(format);
const options = {name:'AES-GCM',length:256};
const encode = bytes => {
  let binary = '';
  for (let i=0; i<bytes.length; i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
};
const decode = value => {
  if (typeof value !== 'string') throw Error('Invalid data.');
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
};

async function derive(passphrase,salt,usage) {
  const base = await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,options,false,[usage]);
}
export const isProtected = value => value?.format === format;

export async function protectBackup(s,passphrase) {
  if (typeof passphrase !== 'string' || passphrase.trim().length < 12) throw Error('Use at least 12 characters.');
  if (!globalThis.crypto?.subtle) throw Error('Encrypted export requires Web Crypto in a secure browser.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(passphrase,salt,'encrypt');
  const bytes = await crypto.subtle.encrypt({name:options.name,iv,additionalData:context},key,encoder.encode(JSON.stringify(s)));
  return {format,salt:encode(salt),iv:encode(iv),data:encode(new Uint8Array(bytes))};
}

export async function readProtected(data,passphrase) {
  if (!isProtected(data)) throw Error('Unsupported encrypted backup.');
  if (!globalThis.crypto?.subtle) throw Error('Encrypted restore requires Web Crypto in a secure browser.');
  try {
    const salt=decode(data.salt), iv=decode(data.iv);
    if (salt.length!==16 || iv.length!==12) throw Error('Invalid header.');
    const key=await derive(passphrase,salt,'decrypt');
    const plain=await crypto.subtle.decrypt({name:options.name,iv,additionalData:context},key,decode(data.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw Error('Check the passphrase and backup file. No records were changed.');
  }
}
