# Angadi

Reskinnable single-shop e-commerce platform (Angular 22 SSR + Tailwind + Supabase + Razorpay),
in English, Tamil and Malayalam.

**Start with [PROJECT_GUIDE.md](PROJECT_GUIDE.md).** It covers the stack, structure, config schema,
tenancy modes, rules, commands, tests and current status.

## Quick start

```bash
npm install
cp .env.example .env      # then fill in SUPABASE_URL / SUPABASE_ANON_KEY
npm start                 # http://localhost:4200/?shop=kaveri-silks  or  ?shop=thottam-fresh
npm run check             # i18n check + unit tests + production build
```
