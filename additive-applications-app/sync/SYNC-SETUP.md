# Sync between devices (admin setup)

Sync keeps each person's entries in step across their phone, tablet and computer. Each person gets their **own token**: a token only ever sees that person's entries. The same server also holds the list of **audit sites** that appears in everyone's Settings dropdown.

It runs on a free **Cloudflare Worker** with Cloudflare's KV storage. The free plan allows 1,000 saves a day and 1 GB of storage, which is plenty for a team.

> ⚠️ Entries, including photos, are stored in the admin's Cloudflare account. Check with IT that this is OK for this data before the team relies on it. A company version could keep everything in SharePoint instead.

---

## 1. Create the server (once)

1. Sign up or sign in at **dash.cloudflare.com**.
2. **Storage & Databases → KV → Create** a namespace called `am-apps-sync`.
3. **Workers & Pages → Create → Create Worker.** Name it, for example, `am-apps-sync`, then click **Deploy**.
4. Click **Edit code**, delete the sample, paste the whole of **`worker.js`**, and click **Deploy**.
5. In the Worker, go to **Settings → Bindings → Add → KV namespace**:
   - Variable name: `DATA`
   - Namespace: `am-apps-sync`
6. Still in **Settings**, under **Variables and Secrets → Add**, add:

   | Type | Name | Value |
   |---|---|---|
   | **Secret** | `TOKENS` | `{"<Miko's token>": "Miko", "<Brenden's token>": "Brenden"}` |
   | Text | `SITES` | `[{"id": "plant-a-dec-2026", "label": "Plant A – Dec 2026"}]` |

7. Click **Deploy** again. The server's address is shown at the top, something like `https://am-apps-sync.<you>.workers.dev`.

### Making a token

A token is just a long random code. In PowerShell:
```powershell
[guid]::NewGuid().ToString("N")
```
Each run gives a new one. Make one per person and add it to `TOKENS` next to their name. The name is only used to keep each person's entries separate. Use the same name as their Notes folder, for example `"Brenden"`.

---

## 2. Give each person their sync link

Send each person a link in this form. Send it privately, since the token works like a password:
```
https://am-apps-sync.<you>.workers.dev#<their token>
```

They open the app → ⚙︎ → paste the link into **Sync server**. The token box fills in by itself. Then they tap **Refresh audit sites**, pick their **Audit site**, and tap **Save**. They do this on each device they use.

After that, the app syncs when it opens, after every save or delete, and when they tap **Sync now** on the home screen. If the same entry was changed on two devices, the copy changed last wins. Deleting an entry deletes it on all of that person's devices.

Changes can take up to about a minute to show on another device. That's how Cloudflare's storage spreads them out.

---

## 3. Audit sites

`SITES` is the list people see in the **Audit site** dropdown. Each site has:
- **id:** a short code with no spaces, such as `plant-a-dec-2026`. The workflow uses it to find the folder.
- **label:** the name people see.

The folder each id points to is set in the **Teams workflow**, where only the admin can change it. See *Audit sites* in `sharepoint/SHAREPOINT-SETUP.md`. **Add every new site in both places, using the same id.**

To add a site, edit `SITES` in the Worker and click **Deploy**. People tap **Refresh audit sites** (or just reopen the app) to see it.

## Removing someone

Delete their token from `TOKENS` and click **Deploy**. Their devices stop syncing immediately. Their entries stay on the server, under their name, until you delete them in **KV → am-apps-sync**.
