# Turn on phone alerts

Until you do these steps, Dayfold works as before and shows no phone switches.
It is free. You need about 15 minutes. Do the steps in this order.

> **The service key opens your whole database**: it can read and change the data of every user. Rules do not stop it.
> Never put it in git, in a chat, in an email or in a screenshot. The same is true for the private alert key.

## 1. Publish the rules

1. Open <https://console.firebase.google.com> and choose your project.
2. Go to **Firestore Database**, then **Rules**.
3. Replace everything there with the text of the file `firestore.rules` from this project.
4. Press **Publish**.

## 2. Make the two alert keys

Open Terminal in the project folder. Copy this whole line and press Enter:

```bash
node -e "import('web-push').then(({ generateVAPIDKeys }) => { const k = generateVAPIDKeys(); require('fs').writeFileSync('.env.vapid', 'NEXT_PUBLIC_VAPID_PUBLIC_KEY=' + k.publicKey + '\nVAPID_PRIVATE_KEY=' + k.privateKey + '\n', { mode: 0o600, flag: 'wx' }); console.log('Done. The keys are in the file .env.vapid') })"
```

It shows no key on the screen. Both keys are in the new file `.env.vapid`, and git ignores that file.
If it says `EEXIST`, the file is already there. Use that one.

Make these keys only once. With new keys, a phone gets no alerts until Dayfold is opened on it again.

## 3. Make the service key

This makes a helper account that can use the database and nothing else in your project.
Do not use the key from the Firebase page "Service accounts": that one can do much more.

1. Open <https://console.cloud.google.com/iam-admin/serviceaccounts/create>. At the top, choose the same project
   as in step 1.
2. Name: `phone-alerts`. Press **Create and continue**.
3. In **Select a role**, type `Cloud Datastore User` and choose it. This is Google's name for "read and write
   Firestore data". Choose no other role. Press **Continue**, then **Done**.
4. In the list, click the new `phone-alerts` account. Open **Keys**, then **Add key**, then **Create new key**.
5. Choose **JSON** and press **Create**. A `.json` file is downloaded. Do not move it into the project folder.

## 4. Put three values into Vercel

Open <https://vercel.com>, choose the project, then **Settings**, then **Environment Variables**.
Add these three. For each one choose the **Production** environment only.

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | from `.env.vapid`, the part after `=` |
| `VAPID_PRIVATE_KEY` | from `.env.vapid`, the part after `=`. Mark it **Sensitive** |
| `FIREBASE_SERVICE_ACCOUNT` | the whole text of the `.json` file, from `{` to `}`. Mark it **Sensitive** |

To open `.env.vapid`, type `open -e .env.vapid` in Terminal.

When you have saved them, delete the `.json` file and empty the Trash. You can always make a new one.

## 5. Redeploy

New values work only after a new deployment. In Vercel, go to **Deployments**, open the menu of the newest
production deployment, and press **Redeploy**.

## 6. Test

1. On your phone, open the site and install it. On iPhone: **Share**, then **Add to Home Screen**.
2. Open Dayfold from its new icon and sign in.
3. Go to **Settings**, then **Notifications**, and turn on **Phone**. Press **Allow**.
4. Do this during the day, between about 9:00 and 20:00. Add a block to today that starts about 60 minutes from now.
   Leave the app open for two minutes, then close it.
5. Wait. The alert is planned for 45 minutes before the block, so it should come within about 45 minutes from now.

To wait less: 20 minutes after you added the block, open the project in Vercel, go to **Observability**, then
**Schedules**, then **phone-alerts**, and press **Run Schedule**.

## Good to know

- The free Vercel plan checks every 15 minutes and may start each check up to 15 minutes late. So an alert can come
  up to about 30 minutes after its time. That is why alerts are planned early.
- If a phone service is busy, the alert is tried again at the next check. More than 60 minutes late, it is not sent.
- Each person can have alerts on up to 5 devices.
- One check serves up to 100 devices. This keeps the free Firebase limits safe.

## If no alert comes

In Vercel, open **Logs** and search for `Phone alerts`.

| The log says | What to do |
| --- | --- |
| `Phone alerts are off. not set: ...` | That value is missing. Do steps 4 and 5 again. |
| `not on Vercel, or ...` | In Vercel, **Environment Variables**, tick **Enable access to System Environment Variables**. Then do step 5. |
| `VAPID_PRIVATE_KEY is not a valid key` | It was not copied whole. Copy it again from `.env.vapid`, then do step 5. |
| `the two VAPID keys do not belong together` | Copy both keys again from the same `.env.vapid` file. |
| `is not the whole key file` | Copy the whole `.json` text again, with `{` and `}`. |
| `Google sign-in answered 400` or `401` | The service key was deleted. Do steps 3 to 5 again. |
| `no answer, or a bad key` | If you see it once, Google was slow: do nothing. If you see it every time, copy the whole `.json` text again. |
| `Firestore answered 403` | The role is missing. Do step 3 again, with the role **Cloud Datastore User**. |
| `Firestore answered 404` | The service key is from another project. Do step 3 again in the right one. |
| `"failed":{"429":1}`, `503` or `no answer`, with `"retry":1` | The phone service was busy. It is tried again by itself. |
| `"devices":0` | Nothing was due. Check the switches in Settings on the phone. |
| `"failed":{"403":1}` | The alert keys were changed. Open Dayfold on that phone once. |
| `"failed":{"bad signature":1}` | Apple did not accept the sender's signature. Do steps 4 and 5 again. |
| nothing at all | Check that **phone-alerts** is listed and active under **Observability**, **Schedules**. |

The logs hold only numbers. They never show names, texts or keys.

## If a secret key gets out

- **Service key:** open <https://console.cloud.google.com/iam-admin/serviceaccounts>, choose the project and the
  `phone-alerts` account, then **Keys**, and delete the old key. Then make a new one there and do steps 4 and 5 again.
- **Private alert key:** delete `.env.vapid` and do steps 2, 4 and 5 again. Each phone gets alerts again once
  Dayfold has been opened on it.
