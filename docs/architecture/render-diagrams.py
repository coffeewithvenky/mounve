"""Render the architecture views with Graphviz and join them with pdfunite."""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent
HEADER = """
graph [bgcolor="#f5f7fb", pad=.4, nodesep=.42, ranksep=.53,
       fontname="DejaVu Sans", fontsize=23, fontcolor="#122947",
       labelloc=t, labeljust=l, dpi=150]
node [shape=box, style="rounded,filled", fillcolor="#ffffff", color="#adc1d5",
      fontname="DejaVu Sans", fontsize=12, fontcolor="#122947", margin=".21,.14"]
edge [color="#526d89", fontcolor="#344e68", fontname="DejaVu Sans", fontsize=10, arrowsize=.75]
"""
VIEWS = {
    "01-context": r"""
graph [label="01  /  MOUNVE SYSTEM CONTEXT\nPeople, commerce ownership and external providers", rankdir=LR]
shopper [label="SHOPPER\nBrowse, buy, track"]
staff [label="MOUNVE STAFF\nManage stock and fulfil orders"]
platform [label="MOUNVE COMMERCE\nCatalog · stock · cart · orders", fillcolor="#dcedff", color="#447eb9", penwidth=2]
payment [label="PAYMENT GATEWAY\nHosted payment · refunds"]
crm [label="SALESFORCE FREE SUITE\nLeads · contacts · follow-up", fillcolor="#e6f4ef", color="#6aa694"]
email [label="EMAIL SERVICE\nTransactional messages"]
shopper -> platform [label="Shop on HTTPS"]
staff -> platform [label="Operate store"]
platform -> payment [label="Sessions and reconciliation"]
payment -> platform [label="Signed payment events", constraint=false]
platform -> email [label="Order updates"]
staff -> crm [label="CRM work", constraint=false, style=dashed]
platform -> crm [label="Optional async sync", style=dashed]
""",
    "02-deployment": r"""
graph [label="02  /  APPLICATION AND DEPLOYMENT\nPublic entry, private services and release path", rankdir=TB, compound=true]
clients [label="BROWSERS\nShopper and staff"]
ci [label="GITHUB / CI\nTest · build · release"]
gateway [label="PAYMENT GATEWAY"]
subgraph cluster_vps {
  label="UBUNTU VPS  /  SINGLE FAILURE DOMAIN"; color="#adc1d5"; fontcolor="#344e68"; fontsize=12; style=rounded
  caddy [label="CADDY\nPublic HTTPS · port 443", fillcolor="#dcedff", color="#447eb9"]
  app [label="NEXT.JS / NODE.JS\nReact storefront · staff UI\nCatalog · cart · orders · payments"]
  worker [label="BACKGROUND WORKER\nExpiry · reconciliation · outbound jobs"]
  db [label="POSTGRESQL\nCommerce data · audit · durable outbox", shape=cylinder, fillcolor="#e6f4ef", color="#6aa694"]
  caddy -> app [label="Private loopback"]
  app -> db [label="Transactions"]
  worker -> db [label="Claim and update jobs"]
  {rank=same; app; worker}
}
backup [label="OFF-VPS STORAGE\nEncrypted backups"]
ops [label="OPERATIONS\nHealth checks · logs · alerts"]
clients -> caddy [label="HTTPS"]
gateway -> caddy [label="Signed webhook"]
ci -> app [label="Versioned artifact"]
db -> backup
app -> ops [style=dashed, constraint=false]
worker -> ops [style=dashed, constraint=false]
""",
    "03-checkout": r"""
graph [label="03  /  CHECKOUT AND PAYMENT\nStock consistency and failure recovery", rankdir=TB]
begin [label="01  CHECKOUT REQUEST\nRecalculate server-side totals"]
reserve [label="02  DATABASE TRANSACTION\nReserve SKU stock and create pending order", fillcolor="#dcedff", color="#447eb9"]
gateway [label="03  HOSTED PAYMENT\nCreate session outside transaction"]
verify [label="04  VERIFY PAYMENT EVENT\nSignature · order · amount · currency"]
paid [label="05  DATABASE TRANSACTION\nDeduplicate · consume reservation\nMark paid · enqueue confirmation", fillcolor="#e6f4ef", color="#6aa694"]
ship [label="06  FULFILMENT\nSend confirmation and queue order for staff"]
expiry [label="EXPIRY / TIMEOUT\nReconcile first, then release unpaid stock", fillcolor="#fff4df", color="#c49b5c"]
review [label="MANUAL REVIEW\nResolve late capture or mismatch", fillcolor="#fff4df", color="#c49b5c"]
begin -> reserve -> gateway
gateway -> verify [label="Signed event"]
gateway -> expiry [label="Missing or uncertain result", style=dashed]
verify -> paid [label="Matched active reservation"]
verify -> review [label="Late or mismatched", style=dashed]
expiry -> review [label="Late capture", style=dashed]
paid -> ship
""",
    "04-salesforce": r"""
graph [label="04  /  SALESFORCE CRM FRAMEWORK\nLaunch workflow and conditional automation", rankdir=TB, compound=true]
source [label="MOUNVE\nEnquiry · approved customer data\nOrder reference"]
manual [label="LAUNCH\nStaff entry or supported import", fillcolor="#dcedff", color="#447eb9"]
gate [label="API ENTITLEMENT GATE\nEdition · scopes · limits\nExternal ID · privacy controls", fillcolor="#fff4df", color="#c49b5c"]
sync [label="OPTIONAL INTEGRATION\nDurable job · one-way upsert\nRetries · failure review"]
subgraph cluster_sf {
  label="SALESFORCE FREE SUITE  /  VERIFY IN TARGET ORG"; color="#6aa694"; fontcolor="#344e68"; fontsize=12; style=rounded
  leads [label="LEAD\nEnquiry or prospect", fillcolor="#e6f4ef"]
  contacts [label="CONTACT\nKnown customer", fillcolor="#e6f4ef"]
  tasks [label="TASK\nStaff follow-up", fillcolor="#e6f4ef"]
  leads -> tasks
  contacts -> tasks
}
source -> manual
source -> gate [style=dashed]
gate -> sync [label="Approved and tested", style=dashed]
manual -> leads
manual -> contacts
sync -> leads [style=dashed]
sync -> contacts [style=dashed]
""",
}

pdfs = []
for name, graph in VIEWS.items():
    source = f"digraph {{\n{HEADER}\n{graph}\n}}"
    for kind in ("png", "pdf"):
        target = ROOT / f"{name}.{kind}"
        subprocess.run(
            ["dot", f"-T{kind}", "-o", str(target)],
            input=source,
            text=True,
            check=True,
        )
    pdfs.append(ROOT / f"{name}.pdf")

subprocess.run(
    ["pdfunite", *map(str, pdfs), str(ROOT / "mounve-architecture-diagrams.pdf")],
    check=True,
)
for pdf in pdfs:
    pdf.unlink()
