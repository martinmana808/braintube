# Send to BrainTube: the iOS Shortcut

Share anything from your iPhone (YouTube, Instagram, Safari, any app with a share button), tap **Send to BrainTube**, and the link is saved in BrainTube.

| You share | You can choose |
|---|---|
| A YouTube video (Shorts and lives too) | Save video · Follow channel · Both |
| A YouTube channel (`@handle`, `/channel/UC…`, `/c/…`) | Follow channel |
| An Instagram post or reel | Save post |
| Any other web page | Save page |
| An Instagram profile | Not supported: you get a message |

**Save video** only saves the video. **Follow channel** only adds the channel. **Both** does both.

If you have no connection, the link goes into a small queue file. It is sent automatically the next time you use the Shortcut.

---

## 1. Before you start

1. Open BrainTube on a computer, go to **Settings → Share from iPhone**, and click **Create token**.
   The token starts with `bt_`. It is shown **once**. Copy it (AirDrop it to yourself or paste it into a note).
2. You will need the **Endpoint** shown in the same screen. It is your BrainTube address followed by `/api/share`, for example:
   ```
   https://your-braintube.vercel.app/api/share
   ```

You can revoke a token any time in the same Settings section. A revoked token stops working immediately.

---

## 2. Build the Shortcut

Open the **Shortcuts / Atajos** app → **+** → name it **Send to BrainTube**.

Action names are shown as **English / Español**. Apple words a few of them slightly differently between iOS versions; if you can't find one, search for a key word ("URL", "diccionario", "archivo") in the action search bar.

Variable names below (`Token`, `Endpoint`, `Link`…) are the ones you type in **Set Variable / Establecer variable**. Use them exactly, they are referenced later.

### A. Input and settings

**1. Receive input from Share Sheet / Recibir entrada de Hoja para compartir**
- Tap the input types and keep only: **URLs**, **Safari web pages**, **Text** (*URL, Páginas web de Safari, Texto*).
- "If there's no input / Si no hay entrada": **Get Clipboard / Obtener portapapeles**.
- In the Shortcut details (the **ⓘ** button): turn on **Show in Share Sheet / Mostrar en hoja para compartir**.

**2. Text / Texto** → paste your token (`bt_…`).
**3. Set Variable / Establecer variable** → `Token`.

**4. Text / Texto** → your Endpoint (`https://…/api/share`, copied from Settings)
**5. Set Variable / Establecer variable** → `Endpoint`.

**6. Get URLs from Input / Obtener URL de la entrada** → input: **Shortcut Input / Entrada del atajo**.
**7. Get Item from List / Obtener elemento de la lista** → **First Item / Primer elemento**.
**8. Set Variable / Establecer variable** → `Link`.

**9. If / Si** → `Link` **does not have any value / no tiene ningún valor**
- **10. Text / Texto** → **Shortcut Input / Entrada del atajo**
- **11. Set Variable / Establecer variable** → `Link`

**End If / Finalizar si**

> Instagram shares text like "Look at this! https://www.instagram.com/reel/…". Step 6 pulls the link out of it, and the server also finds the link inside any text, so either way works.

### B. Offline check

**12. Get Network Details / Obtener detalles de la red** → **Wi-Fi** → **Network Name / Nombre de la red**.
**13. Set Variable / Establecer variable** → `WiFi`.

**14. Get Network Details / Obtener detalles de la red** → **Cellular / Celular** → **Radio Technology / Tecnología de radio**.
**15. Set Variable / Establecer variable** → `Cell`.

**16. Text / Texto** → `WiFi``Cell` (both variables, nothing else, no spaces).

**17. If / Si** → **Text / Texto** **does not have any value / no tiene ningún valor**
- **18. Append to Text File / Añadir al archivo de texto**
  - Text: `Link|save_item` (the `Link` variable, a vertical bar, the words `save_item`)
  - File path: `braintube-queue.txt` in the **Shortcuts** folder of iCloud Drive
  - **Make New Line / Crear nueva línea**: on
- **19. Show Notification / Mostrar notificación** → `Saved offline, will sync next time`
- **20. Stop This Shortcut / Detener este atajo**

**End If / Finalizar si**

### C. Send the offline queue first

**21. Get File from Folder / Obtener archivo de la carpeta**
- Folder: **Shortcuts** (iCloud Drive), path: `braintube-queue.txt`
- **Error If Not Found / Error si no se encuentra**: **off**

**22. Set Variable / Establecer variable** → `Queue`.

**23. If / Si** → `Queue` **has any value / tiene algún valor**

- **24. Split Text / Dividir texto** → `Queue`, by **New Lines / Saltos de línea**.
- **25. Repeat with Each / Repetir con cada** (item of the split text)
  - **26. If / Si** → **Repeat Item / Elemento de repetición** **has any value / tiene algún valor**
    - **27. Split Text / Dividir texto** → **Repeat Item**, by **Custom / Personalizado**: `|`
    - **28. Set Variable / Establecer variable** → `Parts`
    - **29. Get Item from List / Obtener elemento de la lista** → **First Item** of `Parts` → **30. Set Variable** → `QLink`
    - **31. Get Item from List / Obtener elemento de la lista** → **Last Item / Último elemento** of `Parts` → **32. Set Variable** → `QAction`
    - **33. Get Contents of URL / Obtener contenido de la URL** → URL: `Endpoint`. Tap **Show More / Mostrar más**:
      - Method / Método: **POST**
      - Headers / Encabezados: `Authorization` = `Bearer ` + `Token` (the word Bearer, one space, the variable)
      - Request Body / Cuerpo de la solicitud: **JSON**, two Text fields: `input` = `QLink`, `action` = `QAction`
    - **34. Get Dictionary Value / Obtener valor del diccionario** → key `result` from **Contents of URL**
    - **35. If / Si** → **Dictionary Value** **is / es** `retry`
      - **36. Add to Variable / Añadir a variable** → **Repeat Item** to `Kept`
    - **Otherwise / De lo contrario**
      - **37. Get Dictionary Value / Obtener valor del diccionario** → key `message` from **Contents of URL**
      - **38. If / Si** → **Dictionary Value** **does not have any value / no tiene ningún valor**
        - **39. Add to Variable / Añadir a variable** → **Repeat Item** to `Kept` (the server did not answer properly: keep it)
      - **Otherwise / De lo contrario**
        - **40. Show Notification / Mostrar notificación** → **Dictionary Value** (e.g. "Saved: …")
      - **End If / Finalizar si**
    - **End If / Finalizar si**
  - **End If / Finalizar si**
- **End Repeat / Finalizar repetición**
- **41. If / Si** → `Kept` **has any value / tiene algún valor**
  - **42. Combine Text / Combinar texto** → `Kept`, with **New Lines / Saltos de línea**
  - **43. Save File / Guardar archivo** → Shortcuts folder, path `braintube-queue.txt`, **Ask Where to Save / Preguntar dónde guardar**: off, **Overwrite If File Exists / Sobrescribir si el archivo existe**: on
- **Otherwise / De lo contrario**
  - **44. Delete Files / Eliminar archivos** → `Queue`, **Confirm Before Deleting / Confirmar antes de eliminar**: off
- **End If / Finalizar si**

**End If / Finalizar si**

### D. Ask the server what this link is

**45. Get Contents of URL / Obtener contenido de la URL** → `Endpoint`, **POST**, header `Authorization` = `Bearer ` + `Token`, JSON body: `input` = `Link`, `action` = `inspect`.
**46. Set Variable / Establecer variable** → `Inspect`.

**47. Get Dictionary Value / Obtener valor del diccionario** → key `result` from `Inspect` → **48. Set Variable** → `Result`.

**49. If / Si** → `Result` **is / es** `error`
- **50. Get Dictionary Value** → key `message` from `Inspect`
- **51. Show Notification / Mostrar notificación** → **Dictionary Value** (e.g. "Instagram profiles can't be followed")
- **52. Stop This Shortcut / Detener este atajo**

**End If / Finalizar si**

**53. If / Si** → `Result` **is not / no es** `ok`
- **54. Append to Text File / Añadir al archivo de texto** → `Link|save_item` to `braintube-queue.txt` (Shortcuts folder), new line on
- **55. Show Notification / Mostrar notificación** → `Saved offline, will sync next time`
- **56. Stop This Shortcut / Detener este atajo**

**End If / Finalizar si**

### E. Choose and send

**57. Get Dictionary Value / Obtener valor del diccionario** → key `options` from `Inspect` → **58. Set Variable** → `Options`.

**59. Count / Contar** → `Options`.

**60. If / Si** → **Count / Recuento** **is / es** `1`
- **61. Get Item from List / Obtener elemento de la lista** → **First Item** of `Options` → **62. Set Variable** → `Choice`

**Otherwise / De lo contrario**
- **63. Get Dictionary Value** → key `message` from `Inspect` (the video title, used as the menu title)
- **64. Choose from List / Seleccionar de la lista** (*Elegir de la lista*) → `Options`, prompt: **Dictionary Value**
- **65. Set Variable / Establecer variable** → `Choice`

**End If / Finalizar si**

**66. Get Contents of URL / Obtener contenido de la URL** → `Endpoint`, **POST**, header `Authorization` = `Bearer ` + `Token`, JSON body: `input` = `Link`, `action` = `Choice`.
**67. Set Variable / Establecer variable** → `Reply`.

**68. Get Dictionary Value** → key `result` from `Reply` → **69. Set Variable** → `Result`.

**70. If / Si** → `Result` **is / es** `retry`
- **71. Append to Text File / Añadir al archivo de texto** → `Link|Choice` to `braintube-queue.txt`, new line on
- **72. Show Notification / Mostrar notificación** → `Saved offline, will sync next time`
- **73. Stop This Shortcut / Detener este atajo**

**End If / Finalizar si**

**74. Get Dictionary Value / Obtener valor del diccionario** → key `message` from `Reply`.
**75. Show Notification / Mostrar notificación** → **Dictionary Value**.

Done. Share a YouTube link to it to try.

---

## 3. How the offline queue works

- File: **iCloud Drive → Shortcuts → `braintube-queue.txt`**. One line per pending link: `url|action`, for example
  ```
  https://youtu.be/aircAruvnKk|save_item
  https://www.youtube.com/@veritasium|Follow channel
  ```
  The action can be an action name (`save_item`, `follow_source`, `both`) or an option label (`Save video`, `Follow channel`, `Both`, `Save post`, `Save page`).
- Links are queued when the phone has no Wi-Fi and no cellular connection, and when the server says `result: "retry"` or doesn't answer properly.
- When you are offline the Shortcut can't ask what kind of link it is, so queued links use `save_item`. If you wanted to follow a channel, share it again when you're online.
- Every run sends the queue first. Lines that worked (`result: "ok"`) or can never work (`result: "error"`) are removed. The rest stay for next time.
- **Limitation:** if the connection drops in the middle of a request, iOS stops the Shortcut with its own error ("The Internet connection appears to be offline") and that link is not queued. Share it again.

Each share uses 2 requests (inspect + save), plus 1 per queued line. A token allows 60 requests per hour.

---

## 4. Server replies (reference)

Every reply is JSON with at least:

```json
{ "ok": true, "result": "ok", "message": "Saved: But what is a neural network?" }
```

- `result`: `ok` (done) · `retry` (keep it queued: token revoked, rate limit, YouTube quota, server trouble) · `error` (will never work: not a link, Instagram profile, wrong action).
- `message`: short text for the notification.
- `inspect` also returns `type` (`youtube_video`, `youtube_channel`, `instagram_post`, `web`), `title` when known, `options` (the labels for the menu), and `alreadySaved` / `alreadyFollowing`.
- Saving also returns `status` (`saved`, `followed`, `both`, `duplicate`), `item` (the saved row) and/or `channel` (the followed channel).

HTTP codes: 200 ok · 400 bad request (no link, bad JSON, unknown action) · 401 invalid or revoked token · 405 not POST · 422 can't do that with this link (Instagram profile, follow a web page) · 429 rate limited · 500/502/503 server or YouTube trouble.

---

## 5. Test it with curl

```bash
TOKEN=bt_your_token_here
URL=https://your-braintube.vercel.app/api/share   # the Endpoint from Settings
# Local: URL=http://localhost:3000/api/share  (run `vercel dev` first)

# Inspect (never saves anything)
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"https://youtu.be/aircAruvnKk?si=abc","action":"inspect"}'

# Save a YouTube video (does not follow the channel)
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"https://youtu.be/aircAruvnKk?si=abc","action":"save_item","note":"Watch this weekend"}'

# Follow the channel of a video (does not save the video)
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"https://www.youtube.com/watch?v=aircAruvnKk","action":"follow_source"}'

# Both, using the menu label as the action
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"https://youtube.com/shorts/dQw4w9WgXcQ?feature=share","action":"Both"}'

# Follow a channel from its handle
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"https://www.youtube.com/@veritasium","action":"Follow channel"}'

# Save an Instagram reel (shared as text with the link inside)
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"Look at this https://www.instagram.com/reel/C3xYz12AbCd/?igsh=MWQ1ZGUxMzBkMA==","action":"Save post"}'

# Save a web page (tracking params are removed)
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"https://example.com/?utm_source=newsletter","action":"Save page"}'

# Instagram profile → 422 "Instagram profiles can't be followed"
curl -s -X POST "$URL" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"input":"https://www.instagram.com/natgeo/","action":"inspect"}'

# Wrong token → 401
curl -s -X POST "$URL" -H "Authorization: Bearer bt_wrong" -H 'Content-Type: application/json' \
  -d '{"input":"https://example.com","action":"inspect"}'
```

Or run the whole set: `BT_TOKEN=bt_… scripts/smoke-share.sh` (add `BASE=https://your-braintube.vercel.app` to hit the live site, `BT_REVOKED_TOKEN=bt_…` to check a revoked token, `ONLY_INSPECT=1` to skip the cases that save).

---

## 6. Troubleshooting

- **"Invalid token"**: the token was mistyped or deleted. Create a new one in Settings and paste it into step 2.
- **"This token was revoked"**: create a new token.
- **"Too many requests"**: wait a few minutes (60 requests per hour per token).
- **Nothing happens from Instagram**: make sure the input types in step 1 include **Text**; Instagram shares text, not a URL.
- **The Shortcut is missing from the share sheet**: check **Show in Share Sheet** in the Shortcut details, then scroll the share sheet's action list to the bottom and tap **Edit Actions** to add it.
