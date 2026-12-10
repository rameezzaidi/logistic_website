# CRM: Option A vs Option B (brief section 4 and 19)

## Recommendation
**Option B – custom CRM**, built into the platform (this codebase). TIG Group's requirements are
specific (quotation approval by a second person, division routing, customer-portal visibility of
quotations and shipments, AI hand-off, strict data ownership), and the custom CRM meets them with no
per-user licence fees. Option A remains a valid choice if TIG Group expects a large sales team or
needs marketing automation from day one.

| | Option A – established CRM (e.g. HubSpot Sales Hub, Zoho CRM) | Option B – custom CRM (built here) |
|---|---|---|
| Functionality | Very broad: email sequences, marketing, mobile apps | Exactly the brief: leads, pipeline, quotations with approval, tasks, timeline, dashboards, portal link |
| Website / portal integration | Via API + middleware; portal visibility needs extra build | Native: same database, no sync, no duplicates |
| Quotation approval rule | Needs higher-tier plan or custom workflow | Built in and tested |
| Ownership | Data in vendor cloud; export available | TIG Group owns code, database and server |
| Scalability | Vendor-managed | Scales with server size; PostgreSQL handles millions of records |
| Licensing | Per user per month, rises with tier and team size | None |
| Recurring costs | Licences + integration maintenance | Hosting + support retainer |
| Limitations | Customisation limits, vendor lock-in, price changes | New features are development work; no native mobile app (responsive web instead) |
| Time to start | Fast for basic use | Already built; configuration + training |

## What is priced separately for each option
- **A:** implementation and configuration, website/portal integration (API + webhooks), user licences
  (monthly/annual), training, maintenance.
- **B:** configuration and data import, training, maintenance and support retainer; hosting is shared
  with the website.
