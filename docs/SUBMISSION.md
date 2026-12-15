# Kobo Submission Pack

Ready to paste into the GDG OAU Builders Jam submission form.

## Project name

Kobo

## One-line pitch

An offline-first campus wallet for OAU that lets students pay vendors in airplane mode with QR codes and settles to banks through Novac when either phone reconnects.

## What it does

Kobo is an offline-first campus wallet PWA built for Obafemi Awolowo University. Students top up online by card on Novac's payment page or by transfer to their own Novac virtual account, then move up to ₦5,000 onto their phone as signed offline money for 72 hours. At the counter, even with both phones in airplane mode, the vendor shows a request QR, the student confirms with a 4-digit PIN and shows a signed payment QR, and the vendor's phone verifies it offline in seconds. When either phone regains signal, the payment settles in a double-entry Postgres ledger (0.5% vendor fee, free for students). Vendors check their sales and prepare cash-outs on Telegram; bank payouts through Novac are built and open once Novac approves our server's address.

## The problem it solves on the OAU campus

On the OAU campus, small everyday payments at butteries and print shops fail constantly even when students have money in their bank accounts. Mobile data runs out mid-week, network signal drops inside lecture theatres, hostels, and during power outages, and bank transfers stall on pending screens. Vendors wait twenty minutes for credit alerts or get burnt by fake transfer screenshots. Physical cash is scarce, POS agents charge withdrawal fees, and vendors often lack change. Every existing payment app assumes a live internet connection at checkout. Kobo lets students pay with no data while giving vendors instant proof of payment.

## Links

- **Repository:** <https://github.com/adeyanjufuhad/kobo>
- **Live app:** <https://kobo-vert.vercel.app>
- **Demo video:** TODO
