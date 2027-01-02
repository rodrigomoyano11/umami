<p align="center">
  <img src="https://content.umami.is/website/images/umami-logo.png" alt="Umami Logo" width="100">
</p>

<h1 align="center">Umami</h1>

<p align="center">
  <i>Umami is an open-source web and product analytics platform. Understand acquisition, behavior, conversion, and retention with privacy-first analytics — no cookies, self-hosted or in the cloud.</i>
</p>

<p align="center">
  <a href="https://github.com/umami-software/umami/releases"><img src="https://img.shields.io/github/release/umami-software/umami.svg" alt="GitHub Release" /></a>
  <a href="https://github.com/umami-software/umami/blob/master/LICENSE"><img src="https://img.shields.io/github/license/umami-software/umami.svg" alt="MIT License" /></a>
  <a href="https://github.com/umami-software/umami/actions"><img src="https://img.shields.io/github/actions/workflow/status/umami-software/umami/ci.yml" alt="Build Status" /></a>
  <a href="https://cloud.umami.is/share/LGazGOecbDtaIwDr/umami.is" style="text-decoration: none;"><img src="https://img.shields.io/badge/Try%20Demo%20Now-Click%20Here-brightgreen" alt="Umami Demo" /></a>
</p>

---

## 🚀 Getting Started

A detailed getting started guide can be found at [umami.is/docs](https://umami.is/docs/).

---

## 🛠 Installing from Source

### Requirements

- A server with Node.js version 20.19+ (22 LTS recommended).
- Allow at least 4 GiB of available memory for the build. On smaller servers, use the prebuilt Docker image.
- A PostgreSQL database version v12.14+.

### Get the source code and install packages

```bash
git clone https://github.com/umami-software/umami.git
cd umami
pnpm install
```

### Configure Umami

Create an `.env` file with the following:

```bash
DATABASE_URL=connection-url
APP_SECRET=random-string  # generate with: openssl rand -hex 32
```

The connection URL format:

```bash
postgresql://username:mypassword@localhost:5432/mydb
```

#### Google Search Console

The self-hosted Searches report reads Google Search Console performance for one configured website.
Enable the Search Console API in Google Cloud, create a dedicated service account, and add its email
to the intended Search Console property as a **Restricted** user.

Set these variables on the Umami server:

| Variable | Value |
| --- | --- |
| `GOOGLE_SEARCH_CONSOLE_WEBSITE_ID` | The Umami website ID for the property. |
| `GOOGLE_SEARCH_CONSOLE_PROPERTY` | The exact Search Console property identifier, such as `sc-domain:example.com` or `https://example.com/`. |
| `GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT` | The contents of the Google Cloud service account JSON key, stored as a server secret. |

On Vercel, set the credential as a Production secret and redeploy. Sign in and open
**Traffic → Searches** for the configured website to verify clicks and impressions against
Search Console for a finalized date range. The report requests the `webmasters.readonly` scope.
**Today** uses Google's Pacific date. It charts clicks and impressions in the dashboard's time
zone and marks the provisional hours identified by Google. It also shows the latest hour
for which Google returned impressions or clicks.

#### Google Business Profile

Open **Traffic → Business Profile** for the configured self-hosted website. To enable live
metrics, obtain Google Business Profile API approval for a Google Cloud project, enable the
Business Profile Performance API, and authorize an OAuth client for offline access with
an owner or manager of the intended profile. Google requires `business.manage` for this API.

Set these variables on the Umami server:

| Variable | Value |
| --- | --- |
| `GOOGLE_BUSINESS_PROFILE_LOCATION` | The authorized profile's resource name, such as `locations/123456789`. |
| `GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_ID` | The authorized Google OAuth client ID. |
| `GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_SECRET` | The OAuth client secret, stored as a server secret. |
| `GOOGLE_BUSINESS_PROFILE_OAUTH_REFRESH_TOKEN` | The refresh token for the authorized profile, stored as a server secret. |

The report uses the configured `GOOGLE_SEARCH_CONSOLE_WEBSITE_ID` and reads only the
Performance API endpoint for the configured location. Previously saved periods remain
available as historical reports. The live report flags missing recent days and compares
profile actions with the same number of days from the preceding period.

### Build the Application

```bash
pnpm run build
```

The build step will create tables in your database if you are installing for the first time. It will also create a login user with username **admin** and password **umami**. You will be required to change this password after signing in.

### Start the Application

```bash
pnpm run start
```

By default, this will launch the application on `http://localhost:3000`. You will need to either [proxy](https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/) requests from your web server or change the [port](https://nextjs.org/docs/api-reference/cli#production) to serve the application directly.

To bind to the `HOSTNAME` and `PORT` set in your `.env` file, start with `pnpm run start:env` instead.

---

## 🐳 Installing with Docker

Umami provides Docker images as well as a Docker compose file for easy deployment.

Docker image:

```bash
docker pull docker.umami.is/umami-software/umami:latest
```

Docker compose (Runs Umami with a PostgreSQL database):

```bash
docker compose up -d
```

---

## 🔄 Getting Updates

To get the latest features, simply do a pull, install any new dependencies, and rebuild:

```bash
git pull
pnpm install
pnpm build
```

To update the Docker image, simply pull the new images and rebuild:

```bash
docker compose pull
docker compose up --force-recreate -d
```

---

## 🛟 Support

<p align="center">
  <a href="https://github.com/umami-software/umami"><img src="https://img.shields.io/badge/GitHub--blue?style=social&logo=github" alt="GitHub" /></a>
  <a href="https://twitter.com/umami_software"><img src="https://img.shields.io/badge/Twitter--blue?style=social&logo=twitter" alt="Twitter" /></a>
  <a href="https://linkedin.com/company/umami-software"><img src="https://img.shields.io/badge/LinkedIn--blue?style=social&logo=linkedin" alt="LinkedIn" /></a>
  <a href="https://umami.is/discord"><img src="https://img.shields.io/badge/Discord--blue?style=social&logo=discord" alt="Discord" /></a>
</p>

[release-shield]: https://img.shields.io/github/release/umami-software/umami.svg
[releases-url]: https://github.com/umami-software/umami/releases
[license-shield]: https://img.shields.io/github/license/umami-software/umami.svg
[license-url]: https://github.com/umami-software/umami/blob/master/LICENSE
[build-shield]: https://img.shields.io/github/actions/workflow/status/umami-software/umami/ci.yml
[build-url]: https://github.com/umami-software/umami/actions
[github-shield]: https://img.shields.io/badge/GitHub--blue?style=social&logo=github
[github-url]: https://github.com/umami-software/umami
[twitter-shield]: https://img.shields.io/badge/Twitter--blue?style=social&logo=twitter
[twitter-url]: https://twitter.com/umami_software
[linkedin-shield]: https://img.shields.io/badge/LinkedIn--blue?style=social&logo=linkedin
[linkedin-url]: https://linkedin.com/company/umami-software
[discord-shield]: https://img.shields.io/badge/Discord--blue?style=social&logo=discord
[discord-url]: https://discord.com/invite/4dz4zcXYrQ
