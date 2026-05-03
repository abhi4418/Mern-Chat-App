import axios from 'axios';

const KEY_OWNER = 'privateKeyOwner';
const LEGACY_PRIVATE_KEY = 'privateKey';

const getStoredKeys = () => {
  try {
    return JSON.parse(localStorage.getItem('privateKeysByUser') || '{}');
  } catch {
    return {};
  }
};

const saveStoredKeys = (keysByUser) => {
  localStorage.setItem('privateKeysByUser', JSON.stringify(keysByUser));
};

const publicFromPrivateJwk = (privateJwk) => ({
  kty: privateJwk.kty,
  n: privateJwk.n,
  e: privateJwk.e,
  alg: privateJwk.alg || 'RSA-OAEP-256',
  ext: true,
  key_ops: ['encrypt'],
});

const generatePrivateJwk = async () => {
  const keyPair = await window.crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt']
  );

  return window.crypto.subtle.exportKey('jwk', keyPair.privateKey);
};

export const ensureEncryptionKeys = async (user) => {
  const keysByUser = getStoredKeys();
  const legacyOwner = localStorage.getItem(KEY_OWNER);
  const legacyPrivateKey = localStorage.getItem(LEGACY_PRIVATE_KEY);
  let privateJwk = keysByUser[user._id];

  if (!privateJwk && legacyPrivateKey && (!legacyOwner || legacyOwner === user._id)) {
    privateJwk = JSON.parse(legacyPrivateKey);
  }

  if (!privateJwk) {
    privateJwk = await generatePrivateJwk();
  }

  keysByUser[user._id] = privateJwk;
  saveStoredKeys(keysByUser);
  localStorage.setItem(LEGACY_PRIVATE_KEY, JSON.stringify(privateJwk));
  localStorage.setItem(KEY_OWNER, user._id);

  await axios.post(
    `${import.meta.env.VITE_BACKEND_URL}/api/user/publicKey`,
    { publicKey: publicFromPrivateJwk(privateJwk) },
    { headers: { Authorization: `Bearer ${user.token}` } }
  );
};
