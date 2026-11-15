# Product list in Google Sheets

`kadai-products.csv` holds the shop's products, one row per size or type.

## Using it

Firestore holds the product list. The sheet is a convenient way to edit many products at once:

1. Keep the list in Google Sheets (**File → Import → Upload** `kadai-products.csv` the first time).
2. After editing: **File → Download → Comma-separated values (.csv)**.
3. Open `admin.html`, **Choose CSV file**, check the preview, **Import**.

**Export CSV** on the admin page gives the current list in this same format, ready to
open in Sheets. Don't use "Publish to web": it would make prices public.

## Columns

| Column | What to write |
|---|---|
| Product | English name. Every size of the same product uses the same name. |
| Tamil name | Tamil name(s), separated by commas. Only needed on the first row. |
| Other names | Other ways people say it, separated by commas. First row only. |
| Category | plumbing, electrical or hardware. A new word makes a new category. |
| Size / type | `½"`, `50 ml`, `9W`, `16A`, `Black`… Leave empty if there's only one kind. |
| Size Tamil | Tamil for the size or type, e.g. கருப்பு (optional) |
| Size other names | Other ways to say the size or type (optional) |
| Shelf, Box, Price | Numbers |
| Unit | each, roll, pack, kg… |
| Picture | A drawing name (pipe, elbow, bulb…), `products/x.jpg`, or a full https image link |
| Colour | e.g. `#C62828`, tints the tape drawing (optional) |

To add a product, add a row. To change a price, change the number, then import again.
Importing the same file twice changes nothing. Products not in the file are kept unless you
tick "Also delete" on the admin page.
