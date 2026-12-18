import {
  AddonDescriptor,
  LibraryItem,
  StremioUser,
} from '../types/stremio';

const STREMIO_API = 'https://api.strem.io/api';
const STREMIO_LINK_API = 'https://link.stremio.com/api/v2';

export interface QrLinkCreateResult {
  code: string;
  link: string;
  qrcode: string;
}

export type QrPollResult =
  | {status: 'pending'}
  | {status: 'linked'; authKey: string};

export interface AbortSignalLike {
  aborted: boolean;
  addEventListener: (type: 'abort', listener: () => void) => void;
  removeEventListener: (type: 'abort', listener: () => void) => void;
}

export interface FetchRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignalLike;
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  options: FetchRequestOptions = {},
  timeoutMs = 15000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort);
    }
  }

  try {
    const response = await fetch(url, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      signal: controller.signal,
    });
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Respuesta no válida (${response.status})`);
    }
    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status}`);
    }
    return parsed as T;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function postStremioApi<T>(
  endpoint: string,
  body: Record<string, unknown>,
): Promise<T> {
  const data = await fetchJsonWithTimeout<{
    result?: T;
    error?: {code?: number; message?: string};
  }>(`${STREMIO_API}/${endpoint}`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });

  if (data.error) {
    throw new Error(data.error.message || 'Error en la API de Stremio');
  }
  if (data.result === undefined) {
    throw new Error('Respuesta vacía de Stremio');
  }
  return data.result;
}

export async function createQrLink(): Promise<QrLinkCreateResult> {
  const data = await fetchJsonWithTimeout<{
    result?: {
      success?: boolean;
      code?: string;
      link?: string;
      qrcode?: string;
    };
    error?: {code?: number; message?: string};
  }>(`${STREMIO_LINK_API}/create?type=Create`);

  if (data.error) {
    throw new Error(data.error.message || 'No se pudo generar el código QR');
  }
  const code = data.result?.code;
  if (!code) {
    throw new Error('Stremio no devolvió un código de vinculación');
  }
  const link = data.result?.link || `https://link.stremio.com/${code}`;
  const qrcode =
    data.result?.qrcode ||
    `https://link.stremio.com/qr?data=${encodeURIComponent(link)}`;
  return {code, link, qrcode};
}

export async function pollQrLink(code: string): Promise<QrPollResult> {
  const data = await fetchJsonWithTimeout<{
    result?: {authKey?: string};
    error?: {code?: number; message?: string};
  }>(`${STREMIO_LINK_API}/read?type=Read&code=${encodeURIComponent(code)}`);

  if (data.result?.authKey) {
    return {status: 'linked', authKey: data.result.authKey};
  }
  if (data.error?.code === 101 || !data.error) {
    return {status: 'pending'};
  }
  throw new Error(data.error.message || 'Error comprobando código QR');
}

export async function loginWithEmail(
  email: string,
  password: string,
): Promise<{authKey: string; user: StremioUser}> {
  return postStremioApi<{authKey: string; user: StremioUser}>('login', {
    type: 'Login',
    email: email.trim(),
    password,
    facebook: false,
  });
}

export async function getUser(authKey: string): Promise<StremioUser> {
  return postStremioApi<StremioUser>('getUser', {
    type: 'GetUser',
    authKey,
  });
}

export async function getAddonCollection(
  authKey: string,
): Promise<AddonDescriptor[]> {
  const result = await postStremioApi<{addons?: AddonDescriptor[]} | AddonDescriptor[]>(
    'addonCollectionGet',
    {
      type: 'AddonCollectionGet',
      authKey,
      update: true,
    },
  );
  if (Array.isArray(result)) {
    return result;
  }
  return Array.isArray(result?.addons) ? result.addons : [];
}

export async function setAddonCollection(
  authKey: string,
  addons: AddonDescriptor[],
): Promise<void> {
  const cleanAddons = addons.map(({transportUrl, manifest, flags}) => ({
    transportUrl,
    manifest,
    ...(flags ? {flags} : {}),
  }));
  await postStremioApi('addonCollectionSet', {
    type: 'AddonCollectionSet',
    authKey,
    addons: cleanAddons,
  });
}

export async function getLibraryItems(authKey: string): Promise<LibraryItem[]> {
  const result = await postStremioApi<LibraryItem[]>('datastoreGet', {
    type: 'DatastoreGet',
    authKey,
    collection: 'libraryItem',
    ids: [],
    all: true,
  });
  return Array.isArray(result) ? result : [];
}

export async function putLibraryItems(
  authKey: string,
  changes: LibraryItem[],
): Promise<void> {
  await postStremioApi('datastorePut', {
    type: 'DatastorePut',
    authKey,
    collection: 'libraryItem',
    changes,
  });
}
