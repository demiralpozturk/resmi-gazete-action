# resmi-gazete-action

GitHub Action that finds items in Turkey's Official Gazette (Resmî Gazete) matching your keywords or categories.

> **Unofficial; not affiliated with the Presidency of the Republic of Türkiye or the Resmî Gazete.**

It reads the open JSON published by [resmi-gazete-takip](https://demiralpozturk.github.io/resmi-gazete-takip/) and never scrapes resmigazete.gov.tr.

```yaml
- uses: demiralpozturk/resmi-gazete-action@v1
  with:
    keywords: gümrük, ithalat, dahilde işleme
    categories: gumruk, dis-ticaret
```

Documentation is work in progress.

## License

MIT
