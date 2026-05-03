import axios from 'axios';

const ENVELOPE_VERSION = 1;
const HYBRID_ALG = 'RSA-OAEP-256+A256GCM';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const bytesToBase64 = (bytes) => {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
};

const base64ToBytes = (base64) =>
  Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

const importPublicKey = async (publicKey) =>
  window.crypto.subtle.importKey(
    'jwk',
    typeof publicKey === 'string' ? JSON.parse(publicKey) : publicKey,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['encrypt']
  );

const importPrivateKey = async () => {
  const privateKey = localStorage.getItem('privateKey');
  if (!privateKey) return null;

  return window.crypto.subtle.importKey(
    'jwk',
    JSON.parse(privateKey),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['decrypt']
  );
};

const getPublicKey = async (userId, config) => {
  const { data } = await axios.get(
    `${import.meta.env.VITE_BACKEND_URL}/api/user/${userId}/publicKey`,
    config
  );
  return data.publicKey;
};

const uniqueUsers = (users = []) => {
  const byId = new Map();
  users.forEach((chatUser) => {
    if (chatUser?._id) byId.set(chatUser._id, chatUser);
  });
  return Array.from(byId.values());
};

export const encryptMessageForChat = async (plainText, chat, currentUser, config) => {
  const chatUsers = uniqueUsers(chat?.users);
  const recipients = chatUsers.some((chatUser) => chatUser._id === currentUser._id)
    ? chatUsers
    : [...chatUsers, currentUser];

  if (!recipients.length) {
    throw new Error('No chat recipients found');
  }

  const aesKey = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const rawAesKey = new Uint8Array(await window.crypto.subtle.exportKey('raw', aesKey));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      textEncoder.encode(plainText)
    )
  );

  const keys = await Promise.all(
    recipients.map(async (recipient) => {
      const publicKey = await getPublicKey(recipient._id, config);
      const importedPublicKey = await importPublicKey(publicKey);
      const encryptedKey = new Uint8Array(
        await window.crypto.subtle.encrypt(
          { name: 'RSA-OAEP' },
          importedPublicKey,
          rawAesKey
        )
      );

      return {
        userId: recipient._id,
        encryptedKey: bytesToBase64(encryptedKey),
      };
    })
  );

  return JSON.stringify({
    v: ENVELOPE_VERSION,
    alg: HYBRID_ALG,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
    keys,
  });
};

export const isEncryptedEnvelope = (content) => {
  try {
    const parsed = JSON.parse(content);
    return parsed?.v === ENVELOPE_VERSION && parsed?.alg === HYBRID_ALG;
  } catch {
    return false;
  }
};

export const decryptMessageContent = async (message, chat, currentUser) => {
  const content = message?.content || '';
  let privateKey = null;

  try {
    privateKey = await importPrivateKey();
  } catch {
    privateKey = null;
  }

  try {
    const envelope = JSON.parse(content);
    if (envelope?.v === ENVELOPE_VERSION && envelope?.alg === HYBRID_ALG) {
      if (!privateKey) return '[Unable to decrypt message]';

      const keyEntry = envelope.keys?.find((entry) => entry.userId === currentUser._id);
      if (!keyEntry?.encryptedKey) return '[Message was not encrypted for you]';

      const rawAesKey = await window.crypto.subtle.decrypt(
        { name: 'RSA-OAEP' },
        privateKey,
        base64ToBytes(keyEntry.encryptedKey)
      );
      const aesKey = await window.crypto.subtle.importKey(
        'raw',
        rawAesKey,
        { name: 'AES-GCM' },
        false,
        ['decrypt']
      );
      const decrypted = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
        aesKey,
        base64ToBytes(envelope.ciphertext)
      );

      return textDecoder.decode(decrypted);
    }

    if (Array.isArray(envelope)) {
      if (message.sender?._id === currentUser._id) return content;
      if (!privateKey) return content;

      const entry = envelope.find((item) => item.userId === currentUser._id);
      if (!entry?.encrypted) return content;

      const decrypted = await window.crypto.subtle.decrypt(
        { name: 'RSA-OAEP' },
        privateKey,
        base64ToBytes(entry.encrypted)
      );
      return textDecoder.decode(decrypted);
    }
  } catch {
    if (chat && !chat.isGroupChat && message.sender?._id !== currentUser._id && privateKey) {
      try {
        const decrypted = await window.crypto.subtle.decrypt(
          { name: 'RSA-OAEP' },
          privateKey,
          base64ToBytes(content)
        );
        return textDecoder.decode(decrypted);
      } catch {
        return content;
      }
    }
  }

  return content;
};

export const getLocalPlaintext = (messageId) => {
  try {
    const sentPlaintexts = JSON.parse(localStorage.getItem('sentPlaintexts') || '{}');
    return sentPlaintexts[messageId];
  } catch {
    return undefined;
  }
};

export const setLocalPlaintext = (messageId, plainText) => {
  try {
    const sentPlaintexts = JSON.parse(localStorage.getItem('sentPlaintexts') || '{}');
    sentPlaintexts[messageId] = plainText;
    localStorage.setItem('sentPlaintexts', JSON.stringify(sentPlaintexts));
  } catch {
    // Local cache is only a convenience; encryption should still succeed.
  }
};
