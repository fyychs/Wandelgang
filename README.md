# Wandelgang

A campus app that many students liked was switched off by its developers, so I built this alternative in about two days. Don't expect miracles.

Wandelgang puts the Mensa menus, the Roomfinder, library hours, semester dates and campus life (cinemas, ZHS sports, LMU news) into one web app in English and German that you can install on your phone. It is an independent student project, not an official LMU service.

Use it at <https://wandelgang.fyychs.org>.

## Run your own

You need Docker and a TLS proxy such as Caddy in front of it.

```bash
cp .env.example .env   # fill in IMPRINT_*: the server refuses to start without an imprint
docker compose up -d --build
```

It listens on `127.0.0.1:3000`. English versions of menus, courses and news come from a language model when `LLM_API_KEY` is set; `MACHINE_TRANSLATION=off` switches that off, and the German originals show instead. More in `docs/HOSTING.md`; how the code is built is in `docs/ARCHITECTURE.md`.

## License

GNU AGPL 3.0 or later (`LICENSE`). Third-party material, including the GPL-3.0 Roomfinder data, is listed in `docs/THIRD_PARTY.md`.
