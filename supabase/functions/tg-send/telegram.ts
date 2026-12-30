// TGSEND PR3: GramJS(npm:telegram, 판 고정 — 설계 docs/design/tg-send.md 3.3 가능성 시험에서 고른 판) 얇은 어댑터.
// 판은 2.26.22(npm 'latest', Node 판). 2.26.21은 npm 'browser' 꼬리표의 브라우저 판이라 TCP 소켓(PromisedNetSockets)이
// 빈 껍데기다 — Deno는 GramJS가 Node로 보므로 그 빈 소켓을 골라 연결이 늘 조용히 실패했다(TGSEND-CONN, 설계 3.3).
// 가능성 시험은 `npm:telegram@2`(= 2.26.22)로 돌았고, 그 판이 스스로 알리는 판 번호가 2.26.21이라 판을 잘못 적었었다.
// handler.ts의 TgClient 모양만 맞춘다. 판단(누구에게·언제·몇 명)은 handler.ts와 DB가 한다.
// 기록: 라이브러리 기록은 끈다(세션·번호가 기록에 남지 않게). 텔레그램 '너무 빠름'은 기다리지 않고 바로 오류로 받는다(floodSleepThreshold 0).
import { Api, password as tgPassword, sessions, TelegramClient } from "npm:telegram@2.26.22";
import { Logger } from "npm:telegram@2.26.22/extensions/index.js";
import { LogLevel } from "npm:telegram@2.26.22/extensions/Logger.js";
import bigInt from "npm:big-integer@1.6.52";
import { Buffer } from "node:buffer";
import { APP_NAME } from "../_shared/brand-folders.mjs";
import { tgTryConnect } from "./handler.ts";
import type { TgClient, TgConnect, TgGroup, TgPeer, TgUser } from "./handler.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

function userOf(u: Any): TgUser | null {
  if (!u || u.className !== "User") return null;
  const username = typeof u.username === "string" && u.username
    ? u.username
    : Array.isArray(u.usernames) ? (u.usernames.find((x: Any) => x?.active)?.username ?? null) : null;
  return {
    id: String(u.id),
    accessHash: u.accessHash != null ? String(u.accessHash) : null,
    firstName: u.firstName ?? null,
    lastName: u.lastName ?? null,
    username,
    bot: Boolean(u.bot),
    deleted: Boolean(u.deleted),
    self: Boolean(u.self),
    contact: Boolean(u.contact),
  };
}

const inputUser = (id: string, accessHash: string | null) =>
  new Api.InputUser({ userId: bigInt(id) as Any, accessHash: bigInt(accessHash ?? "0") as Any });
const inputPeer = (u: TgUser) =>
  u.self ? new Api.InputPeerSelf() : new Api.InputPeerUser({ userId: bigInt(u.id) as Any, accessHash: bigInt(u.accessHash ?? "0") as Any });
// 단체방(TGSEND2 PR5): 일반 단체방(Chat)과 큰 단체방(megagroup Channel)만. 방송 채널·나간 방·닫힌 방·옮겨 간 옛 방은 방으로 치지 않는다.
const count = (v: Any) => (Number.isInteger(Number(v)) && Number(v) >= 0 && v != null ? Number(v) : null);
function groupOf(c: Any): TgGroup | null {
  if (!c) return null;
  if (c.className === "Chat") {
    if (c.left || c.deactivated || c.migratedTo) return null;
    return { kind: "chat", id: String(c.id), accessHash: null, title: String(c.title ?? ""), members: count(c.participantsCount), admin: Boolean(c.creator || c.adminRights), slow: false };
  }
  if (c.className === "Channel") {
    if (!c.megagroup || c.broadcast || c.left) return null;
    return {
      kind: "channel", id: String(c.id), accessHash: c.accessHash != null ? String(c.accessHash) : null, title: String(c.title ?? ""),
      members: count(c.participantsCount), admin: Boolean(c.creator || c.adminRights), slow: Boolean(c.slowmodeEnabled),
    };
  }
  return null;
}
const isGroup = (p: TgPeer): p is TgGroup => (p as TgGroup).kind === "chat" || (p as TgGroup).kind === "channel";
const peerOf = (p: TgPeer) =>
  !isGroup(p) ? inputPeer(p) : p.kind === "chat"
    ? new Api.InputPeerChat({ chatId: bigInt(p.id) as Any })
    : new Api.InputPeerChannel({ channelId: bigInt(p.id) as Any, accessHash: bigInt(p.accessHash ?? "0") as Any });

function sentMessageId(result: Any): number {
  if (!result) return 0;
  if (result.className === "UpdateShortSentMessage") return Number(result.id) || 0;
  const updates: Any[] = Array.isArray(result.updates) ? result.updates : [];
  const byId = updates.find((x) => x?.className === "UpdateMessageID");
  if (byId) return Number(byId.id) || 0;
  const created = updates.find((x) => x?.className === "UpdateNewMessage" || x?.className === "UpdateNewChannelMessage");
  return Number(created?.message?.id) || 0;
}

const PART = 512 * 1024, BIG_FILE = 10 * 1024 * 1024;
const randomLong = () => new DataView(crypto.getRandomValues(new Uint8Array(8)).buffer).getBigInt64(0);
// 답이 없으면 멈춘다. 텔레그램 오류 이름(errorMessage)이 없는 오류라 판단 부분이 '갔는지 모름'으로 다룬다.
const within = <T>(p: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, no) => { timer = setTimeout(() => no(new Error("NO_ANSWER")), ms); })]).finally(() => clearTimeout(timer));
};

// 연결: 443 포트(useWSS) 먼저, 안 되면 80 포트. Deno에서 GramJS는 Node로 판정돼 두 길 모두 node:net 소켓(MTProto)을 쓴다.
// 가능성 시험(설계 3.2)에서 Edge 런타임 안 두 길 모두 됨.
const makeClient = (session: string, creds: { apiId: number; apiHash: string }, useWSS: boolean) =>
  new TelegramClient(new sessions.StringSession(session), creds.apiId, creds.apiHash, {
    connectionRetries: 1, // 0이면 연결을 한 번도 시도하지 않는다(가능성 시험 2차)
    autoReconnect: false,
    useWSS,
    timeout: 10,
    floodSleepThreshold: 0,
    deviceModel: `${APP_NAME} 서버`, // 텔레그램 '기기' 목록에 보이는 이름(사용자가 알아보고 끊을 수 있게)
    systemVersion: "Edge",
    appVersion: "1.0",
    langCode: "ko",
    systemLangCode: "ko",
    baseLogger: new Logger(LogLevel.NONE), // 만들 때 찍는 판 안내까지 끈다
  });

// 연결 실패 원인은 여기서 찍지 않는다(어댑터는 기록하지 않음). 진짜 오류는 tgTryConnect가 onError 고리로 모아 diag에 담고,
// 기록은 판단 부분(handler)의 log 한 곳이 글자만 남겨 쓴다(tgConnectDiag).
const tryConnect = (client: TelegramClient, way: string, notes: string[]) => {
  try { (client as Any).setLogLevel("none"); } catch { /* 옛 판 */ }
  return tgTryConnect(client as Any, way, notes);
};

export const connectGramjs: TgConnect = async (session, creds) => {
  const notes: string[] = [];
  let client = makeClient(session, creds, true);
  if (!(await tryConnect(client, "wss", notes))) {
    client = makeClient(session, creds, false);
    if (!(await tryConnect(client, "tcp", notes))) throw { errorMessage: "CONNECT_FAILED", diag: notes.join(";") };
  }
  const api: TgClient = {
    save: () => String((client.session as Any).save() || ""),
    async sendCode(phone) {
      const r: Any = await client.sendCode({ apiId: creds.apiId, apiHash: creds.apiHash }, phone);
      return String(r?.phoneCodeHash || "");
    },
    async signIn(phone, phoneCodeHash, code) {
      const r: Any = await client.invoke(new Api.auth.SignIn({ phoneNumber: phone, phoneCodeHash, phoneCode: code }));
      const me = userOf(r?.user);
      if (!me) throw { errorMessage: "SIGN_UP_REQUIRED" };
      return me;
    },
    async checkPassword(pw) {
      const info: Any = await client.invoke(new Api.account.GetPassword());
      const check: Any = await tgPassword.computeCheck(info, pw);
      const r: Any = await client.invoke(new Api.auth.CheckPassword({ password: check }));
      const me = userOf(r?.user);
      if (!me) throw { errorMessage: "NO_USER" };
      return me;
    },
    async me() {
      const r: Any = await client.invoke(new Api.users.GetUsers({ id: [new Api.InputUserSelf()] }));
      const me = userOf(Array.isArray(r) ? r[0] : null);
      if (!me) throw { errorMessage: "NO_USER" };
      return { ...me, self: true };
    },
    async logOut() {
      await client.invoke(new Api.auth.LogOut());
    },
    async contacts() {
      const r: Any = await client.invoke(new Api.contacts.GetContacts({ hash: bigInt(0) as Any }));
      return (Array.isArray(r?.users) ? r.users : []).map(userOf).filter(Boolean) as TgUser[];
    },
    async contactList() {
      const r: Any = await within(client.invoke(new Api.contacts.GetContacts({ hash: bigInt(0) as Any })), 30_000);
      return Array.isArray(r?.users) ? r.users.map(userOf).filter(Boolean) as TgUser[] : null; // ContactsNotModified에는 users가 없다
    },
    async search(q, limit) {
      // 개인 찾기 결과(my_results: 내 연락처·대화 상대)만 쓴다. 전체 공개 찾기 결과(results)는 버린다(설계 6절).
      const r: Any = await client.invoke(new Api.contacts.Search({ q, limit }));
      const mine = new Set((Array.isArray(r?.myResults) ? r.myResults : [])
        .filter((p: Any) => p?.className === "PeerUser").map((p: Any) => String(p.userId)));
      return (Array.isArray(r?.users) ? r.users : []).map(userOf).filter((u: TgUser | null) => u && mine.has(u.id)) as TgUser[];
    },
    async lastChats(users) {
      const r: Any = await client.invoke(new Api.messages.GetPeerDialogs({
        peers: users.map((u) => new Api.InputDialogPeer({ peer: inputPeer(u) })),
      }));
      const out: Record<string, number> = {};
      for (const m of Array.isArray(r?.messages) ? r.messages : []) {
        const peer = m?.peerId;
        const id = peer?.className === "PeerUser" ? String(peer.userId) : null;
        const key = id && users.some((u) => u.id === id) ? id : null;
        if (key && Number(m.date) > (out[key] || 0)) out[key] = Number(m.date);
      }
      return out;
    },
    async getUser(id, accessHash) {
      const r: Any = await client.invoke(new Api.users.GetUsers({ id: [inputUser(id, accessHash)] }));
      return userOf(Array.isArray(r) ? r[0] : null);
    },
    async groups(query) {
      // 내 대화 목록 앞 100개의 방 + (찾는 말이 있으면) 개인 찾기 결과(my_results)의 방. 전체 공개 찾기 결과(results)는 버린다.
      const dialogs: Any = await client.invoke(new Api.messages.GetDialogs({
        offsetDate: 0, offsetId: 0, offsetPeer: new Api.InputPeerEmpty(), limit: 100, hash: bigInt(0) as Any,
      }));
      const out: TgGroup[] = (Array.isArray(dialogs?.chats) ? dialogs.chats : []).map(groupOf).filter(Boolean) as TgGroup[];
      if (query) {
        const r: Any = await client.invoke(new Api.contacts.Search({ q: query, limit: 20 }));
        const mine = new Set((Array.isArray(r?.myResults) ? r.myResults : []).map((p: Any) =>
          p?.className === "PeerChat" ? `chat:${p.chatId}` : p?.className === "PeerChannel" ? `channel:${p.channelId}` : ""));
        for (const g of (Array.isArray(r?.chats) ? r.chats : []).map(groupOf)) if (g && mine.has(`${g.kind}:${g.id}`)) out.push(g);
      }
      return out;
    },
    async getGroup(kind, id, accessHash) {
      const r: Any = kind === "chat"
        ? await client.invoke(new Api.messages.GetFullChat({ chatId: bigInt(id) as Any }))
        : await client.invoke(new Api.channels.GetFullChannel({ channel: new Api.InputChannel({ channelId: bigInt(id) as Any, accessHash: bigInt(accessHash ?? "0") as Any }) }));
      const g = groupOf((Array.isArray(r?.chats) ? r.chats : []).find((c: Any) => String(c?.id) === id));
      if (!g || g.kind !== kind) return null;
      const full = r?.fullChat;
      const members = kind === "chat" ? count(Array.isArray(full?.participants?.participants) ? full.participants.participants.length : null) : count(full?.participantsCount);
      return { ...g, members: members ?? g.members, slow: g.slow || Number(full?.slowmodeSeconds) > 0 };
    },
    async send(user, text, randomId) {
      const r: Any = await client.invoke(new Api.messages.SendMessage({
        peer: peerOf(user), message: text, randomId: bigInt(randomId.toString()) as Any, noWebpage: true,
      }));
      return sentMessageId(r);
    },
    async uploadMedia(file, parts) {
      // 조각마다 암호화해 올린다(한꺼번에 3조각까지만 메모리에). 조각 흐름이 중간에 멈추면(파일이 바뀜 등) UploadMedia를 부르지 않는다.
      const fileId = bigInt(randomLong().toString()) as Any;
      const big = file.size > BIG_FILE;
      const total = Math.ceil(file.size / PART);
      let index = 0;
      let batch: Promise<unknown>[] = [];
      for await (const part of parts) {
        const filePart = index++, bytes = Buffer.from(part.buffer, part.byteOffset, part.byteLength);
        const sent = within(client.invoke(big
          ? new Api.upload.SaveBigFilePart({ fileId, filePart, fileTotalParts: total, bytes })
          : new Api.upload.SaveFilePart({ fileId, filePart, bytes })), 60_000);
        sent.catch(() => {}); // 실패는 아래 Promise.all에서 받는다(다음 조각을 기다리는 사이 터지지 않게)
        batch.push(sent);
        if (batch.length === 3) {
          await Promise.all(batch);
          batch = [];
        }
      }
      await Promise.all(batch);
      if (index !== total) throw { errorMessage: "FILE_PARTS_INVALID" };
      const input: Any = big
        ? new Api.InputFileBig({ id: fileId, parts: total, name: file.name })
        : new Api.InputFile({ id: fileId, parts: total, name: file.name, md5Checksum: "" });
      const r: Any = await within(client.invoke(new Api.messages.UploadMedia({
        peer: new Api.InputPeerSelf(),
        media: file.photo ? new Api.InputMediaUploadedPhoto({ file: input }) : new Api.InputMediaUploadedDocument({
          file: input, mimeType: file.mime, forceFile: true, attributes: [new Api.DocumentAttributeFilename({ fileName: file.name })],
        }),
      })), 60_000);
      const x: Any = file.photo ? r?.photo : r?.document;
      if (!x || x.accessHash == null || !x.fileReference) throw { errorMessage: "MEDIA_EMPTY" };
      const id = { id: x.id, accessHash: x.accessHash, fileReference: x.fileReference };
      return file.photo
        ? new Api.InputMediaPhoto({ id: new Api.InputPhoto(id) })
        : new Api.InputMediaDocument({ id: new Api.InputDocument(id) });
    },
    async sendMedia(user, media, caption, randomIds) {
      const long = (v: bigint) => bigInt(v.toString()) as Any;
      const peer = peerOf(user);
      const r: Any = await within(client.invoke(media.length === 1
        ? new Api.messages.SendMedia({ peer, media: media[0] as Any, message: caption, randomId: long(randomIds[0]) })
        : new Api.messages.SendMultiMedia({
          peer, multiMedia: media.map((m, i) => new Api.InputSingleMedia({ media: m as Any, message: i === 0 ? caption : "", randomId: long(randomIds[i]) })),
        }) as Any), 60_000);
      return sentMessageId(r);
    },
    async close() {
      await client.destroy();
    },
  };
  return api;
};
