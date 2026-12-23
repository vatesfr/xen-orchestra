---
unlisted: true
---

# Airgap support and deployment

:::tip
This page is relevant only to official XO Appliances and does not cover XO built from sources.
:::

We are considering two types of air-gapped deployments:

- Physical air gap (completely offline)
- Logical air gap with limited connectivity, or physical air gap with a connected pre-production/QA environment available

## Logical Air Gap

In this scenario, you will need a QA/pre-production XCP-ng pool with Internet access. This pool will serve as a temporary zone for registering and upgrading the XOA, before physically exporting it to the disconnected environment.

### Deployment

[Follow the standard procedure](./getting-started/installation/xoa.md) to deploy the XOA on your pool with Internet access.

Make sure that your appliance is [properly registered](./getting-started/installation/xoa.md#registration) and [up-to-date](./getting-started/updater.md).

It's also good to take a quick look at [the XOA check](./support-and-reference/troubleshooting.md#first-reflex-xoa-check) to detect issues early.

When everything is good, you can shutdown your XOA and export it:

```console
$ xe vm-shutdown uuid=$uuid
$ xe vm-export compress=true uuid=$uuid filename=xoa.xva
Export succeeded
```

> `$uuid` should be replaced by the UUID of your XOA.

Now you need to move the `xoa.xva` file from your connected pool to your airgapped one.

And the last step is to import it in your airgapped pool and start it:

```console
$ xe vm-import filename=xoa.xva
c87a6dc3-9889-acf0-a680-79de3780c08f
$ xe vm-start uuid=c87a6dc3-9889-acf0-a680-79de3780c08f
```

You can now delete the XOA on your connected pool, it is no longer necessary.

### Upgrade

To upgrade your XOA, you need to:

1. shutdown the XOA on your airgapped pool
2. export it to an XVA file
3. move it to your connected pool and import it
4. start it, run the [upgrade process](./getting-started/updater.md)
5. shutdown this XOA
6. export it to an XVA file
7. move it to your airgapped pool and import it
8. start it and check that everything appears correct
9. delete the XOA on your connected pool and the previous XOA on your airgapped pool

For details on the steps, refer to the [_Deployment_ section](#deployment).

## Physical air gap only

In this scenario, you are deploying directly without any prior Internet access. If you have an air gap subscription, Vates will provide you with an XOA and an **airgap data pack** (a `.tar.xz` file) generated for you that registers your appliance and contains your licenses.

Please [contact us](https://vates.tech/contact) if you need more details.

### Deploy Your Air-Gap XOA

After downloading the XOA provided by our support team, follow these steps to deploy it:

1. **Obtain the Deployment Script**: On a machine with internet access (or any non-air-gap machine), run the following command to download the deployment script:

   ```bash
   wget --no-verbose -O deploy.sh https://xoa.io/deploy
   ```

   Alternatively, you can manually copy the content from https://xoa.io/deploy into a file named `deploy.sh`.

2. **Transfer Files to Your XCP-ng Host**: Copy both the `deploy.sh` script and the XOA appliance file (`XOA.xva`) to your air-gapped XCP-ng host.

3. **Make the Script Executable**: On your XCP-ng host, ensure the `deploy.sh` script is executable by running:

   ```bash
   chmod +x deploy.sh
   ```

   Then, execute the following command to deploy the XOA appliance:

   ```bash
   ./deploy.sh XOA.xva
   ```

4. **Follow the Script Instructions**: During the deployment, the script will prompt you for essential network settings such as IP configuration, DNS, and NTP. Follow the on-screen instructions to complete the setup.

### Import your airgap data pack

1. In Xen Orchestra, go to **XOA** → **Licenses**.
2. In the **Airgap data pack** section, drop your `.tar.xz` file and click **Upload**, then click **Continue** in the confirmation window.
3. Click **Activate license** next to your XOA license.
4. Once your licenses are activated and bound, click **Export** under the **Airgap data pack** section and send the exported file to Vates without delay. Your appliance cannot contact Vates servers, so this file is the only way for us to know which licenses you activated and to include them in your next data pack.

:::warning
The first import registers your appliance and switches it to airgap mode: it will no longer contact Vates servers for its licenses and updates. This cannot be undone from Xen Orchestra.
:::

Once registered, your appliance only accepts data packs generated for its registration.

### Update your licenses

When your licenses change (renewal, new licenses…), the cycle is:

1. In **XOA** → **Licenses**, **Airgap data pack** section, click **Export** and send the exported file to Vates.
2. Vates sends you a new data pack.
3. Import it as described in [Import your airgap data pack](#import-your-airgap-data-pack).

:::warning
Importing a data pack replaces the license database of your appliance. Licenses activated since your last export will be lost: always export and send your licenses to Vates before importing a new data pack.
:::

An older data pack than the one already installed is rejected.
