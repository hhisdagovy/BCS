// Canonical welcome-invoice HTML — edit here; bundled at Edge Function deploy.
export const WELCOME_INVOICE_EMAIL_HTML = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="X-UA-Compatible" content="IE=edge" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<title>Welcome to Blue Chip Signals</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<![endif]-->
<style>
  body, table, td, a { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table, td { mso-table-lspace:0pt; mso-table-rspace:0pt; }
  img { -ms-interpolation-mode:bicubic; border:0; line-height:100%; outline:none; text-decoration:none; }
  body { margin:0; padding:0; width:100% !important; height:100% !important; }
  a { text-decoration:none; }
  :root { color-scheme:light dark; supported-color-schemes:light dark; }
  /* Keep the brand surfaces if a dark-mode client tries to recolor them */
  u + .bcs-body .band  { background-color:#0E1318 !important; }
  u + .bcs-body .vault { background-color:#0B0E12 !important; }
  u + .bcs-body .card  { background-color:#FFFFFF !important; }
  u + .bcs-body .stone { background-color:#F2EEE6 !important; }
  u + .bcs-body .cream { background-color:#FAF6EC !important; }
  [data-ogsc] .band    { background-color:#0E1318 !important; }
  [data-ogsc] .vault   { background-color:#0B0E12 !important; }
  [data-ogsc] .card    { background-color:#FFFFFF !important; }
  [data-ogsc] .stone   { background-color:#F2EEE6 !important; }
  [data-ogsc] .cream   { background-color:#FAF6EC !important; }
  [data-ogsc] .ink     { color:#1C2128 !important; }
  [data-ogsc] .ink-mid { color:#43484F !important; }
  [data-ogsc] .ink-soft{ color:#8A8579 !important; }
  [data-ogsc] .on-dark { color:#FFFFFF !important; }
  [data-ogsc] .on-gold { color:#C7B488 !important; }
  @media only screen and (max-width:600px){
    .bcs-container { width:100% !important; }
    .bcs-pad { padding-left:24px !important; padding-right:24px !important; }
    .bcs-btn a { display:block !important; width:auto !important; }
    .bcs-h1 { font-size:30px !important; }
    .bcs-name { font-size:22px !important; }
  }
</style>
</head>
<body class="bcs-body" style="margin:0; padding:0; background-color:#F2EEE6;">
<!-- Preheader -->
<div style="display:none; font-size:1px; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden; mso-hide:all; font-family:Helvetica,Arial,sans-serif;">
  Your membership card is ready. Set your password and your first signals land in Telegram.
  &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
</div>

<table role="presentation" class="stone" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F2EEE6" style="background-color:#F2EEE6;">
  <tr>
    <td align="center" style="padding:36px 16px;">

      <table role="presentation" class="bcs-container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px;">

        <!-- Card shell -->
        <tr>
          <td class="card" bgcolor="#FFFFFF" style="background-color:#FFFFFF; border:1px solid #E6DDC9; border-radius:16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

              <!-- Confirmation eyebrow -->
              <tr>
                <td align="center" style="padding:34px 24px 0 24px;">
                  <span style="display:inline-block; padding:6px 16px; background-color:#FAF6EC; border:1px solid #E1D2AE; border-radius:20px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:10px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#9C8A5F;">&#10003;&nbsp; Membership Confirmed</span>
                </td>
              </tr>

              <!-- Serif welcome -->
              <tr>
                <td class="bcs-pad" align="center" style="padding:18px 44px 0 44px;">
                  <h1 class="ink bcs-h1" style="margin:0; font-family:Georgia,'Times New Roman',serif; font-size:34px; font-weight:400; color:#1C2128; letter-spacing:0.2px; line-height:1.18;">Welcome, {{FIRST_NAME}}.</h1>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" align="center" style="padding:13px 54px 0 54px;">
                  <p class="ink-mid" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; color:#43484F; line-height:1.65;">
                    You&rsquo;ve joined the room where the Algo does the watching. Here is your membership.
                  </p>
                </td>
              </tr>

              <!-- ===== MEMBERSHIP CARD ===== -->
              <tr>
                <td class="bcs-pad" style="padding:26px 40px 0 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0B0E12" class="vault" style="background-color:#0B0E12; border:1px solid #B3A17D; border-radius:14px; border-top:3px solid #B3A17D;">
                    <tr>
                      <td style="padding:22px 24px 22px 24px;">

                        <!-- top row: wordmark | status -->
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td align="left" style="font-family:Georgia,'Times New Roman',serif; font-size:12px; letter-spacing:3px; text-transform:uppercase; color:#C7B488;" class="on-gold">Blue Chip Signals</td>
                            <td align="right" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:9px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#7E8A93;" class="on-gold">&#9670;&nbsp; Active</td>
                          </tr>
                        </table>

                        <!-- chip -->
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;">
                          <tr>
                            <td bgcolor="#B3A17D" style="width:38px; height:27px; background-color:#B3A17D; border-radius:5px; font-size:1px; line-height:1px;">&nbsp;</td>
                          </tr>
                        </table>

                        <!-- coverage / "card number" -->
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;">
                          <tr>
                            <td style="font-family:'SF Mono','Roboto Mono',Consolas,'Courier New',monospace; font-size:15px; letter-spacing:5px; color:#E2CFB5;" class="on-gold">{{TICKERS}}</td>
                          </tr>
                        </table>

                        <!-- cardholder + plan -->
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
                          <tr>
                            <td align="left" valign="bottom" style="width:58%;">
                              <p style="margin:0 0 3px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:8px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#6E7A85;" class="on-gold">Member</p>
                              <p class="bcs-name on-dark" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:19px; font-weight:600; letter-spacing:1px; color:#FFFFFF; line-height:1.2;">{{MEMBER_NAME}}</p>
                            </td>
                            <td align="right" valign="bottom" style="width:42%;">
                              <p style="margin:0 0 3px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:8px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#6E7A85;" class="on-gold">Membership</p>
                              <p class="on-gold" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; letter-spacing:0.5px; color:#C7B488; line-height:1.2;">{{PLAN_NAME}}</p>
                            </td>
                          </tr>
                        </table>

                        <!-- member since -->
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;">
                          <tr>
                            <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:9px; letter-spacing:1px; text-transform:uppercase; color:#5C6770;" class="on-gold">Member since {{ORDER_DATE}}</td>
                          </tr>
                        </table>

                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <!-- ===== /MEMBERSHIP CARD ===== -->

              <!-- Lead CTA -->
              <tr>
                <td class="bcs-btn" align="center" style="padding:28px 24px 4px 24px;">
                  <!--[if mso]>
                  <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="{{ACTIVATE_HREF}}" style="height:50px;v-text-anchor:middle;width:264px;" arcsize="14%" fillcolor="#0E1318" stroke="f">
                  <center style="color:#E2CFB5;font-family:sans-serif;font-size:15px;font-weight:bold;letter-spacing:0.5px;">Activate My Membership</center>
                  </v:roundrect>
                  <![endif]-->
                  <!--[if !mso]><!-->
                  <a href="{{ACTIVATE_HREF}}" style="background-color:#0E1318; color:#E2CFB5; display:inline-block; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; font-weight:700; letter-spacing:0.5px; line-height:50px; text-align:center; text-decoration:none; width:264px; border-radius:8px; border:1px solid #B3A17D;">Activate My Membership</a>
                  <!--<![endif]-->
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:10px 24px 0 24px;">
                  <p class="ink-soft" style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#8A8579;">{{ACTIVATE_NOTE}}</p>
                </td>
              </tr>
              <tr>
                <td class="bcs-pad" style="padding:14px 44px 0 44px;">
                  <p class="ink-soft" style="margin:0 0 6px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#8A8579; line-height:1.5;">
                    Button not working? Paste this link into your browser:
                  </p>
                  <p style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#9C8A5F; line-height:1.5; word-break:break-all;">
                    {{ACTIVATE_HREF}}
                  </p>
                </td>
              </tr>

              <!-- Diamond divider -->
              <tr>
                <td class="bcs-pad" style="padding:30px 60px 0 60px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
                    <td bgcolor="#ECE4D3" style="background-color:#ECE4D3; height:1px; font-size:1px; line-height:1px;">&nbsp;</td>
                    <td style="width:30px; text-align:center; font-family:Georgia,serif; font-size:11px; color:#C2AE80; line-height:1;">&#9670;</td>
                    <td bgcolor="#ECE4D3" style="background-color:#ECE4D3; height:1px; font-size:1px; line-height:1px;">&nbsp;</td>
                  </tr></table>
                </td>
              </tr>

              <!-- Activation checklist -->
              <tr>
                <td class="bcs-pad" align="center" style="padding:26px 36px 0 36px;">
                  <p style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; font-weight:700; color:#9C8A5F; letter-spacing:2px; text-transform:uppercase;">Two Minutes to Live</p>
                </td>
              </tr>

              <!-- Step 1 -->
              <tr>
                <td class="bcs-pad" style="padding:20px 40px 0 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="width:42px;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                          <td bgcolor="#B3A17D" align="center" style="width:30px; height:30px; background-color:#B3A17D; border-radius:15px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; color:#0E1318; line-height:30px; text-align:center;">1</td>
                        </tr></table>
                      </td>
                      <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; padding-bottom:18px;">
                        <p class="ink" style="margin:0 0 3px 0; font-size:16px; font-weight:600; color:#1C2128; line-height:1.4;">Activate your membership</p>
                        <p class="ink-mid" style="margin:0; font-size:14px; color:#5A5F66; line-height:1.6;">{{STEP1_NOTE}}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Step 2 -->
              <tr>
                <td class="bcs-pad" style="padding:0 40px 0 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="width:42px;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                          <td bgcolor="#B3A17D" align="center" style="width:30px; height:30px; background-color:#B3A17D; border-radius:15px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; color:#0E1318; line-height:30px; text-align:center;">2</td>
                        </tr></table>
                      </td>
                      <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; padding-bottom:18px;">
                        <p class="ink" style="margin:0 0 9px 0; font-size:16px; font-weight:600; color:#1C2128; line-height:1.4;">Log in to your dashboard</p>
                        <!--[if mso]>
                        <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="{{LOGIN_LINK}}" style="height:42px;v-text-anchor:middle;width:200px;" arcsize="14%" fillcolor="#FFFFFF" strokecolor="#B3A17D" strokeweight="1px">
                        <center style="color:#7A6A3F;font-family:sans-serif;font-size:14px;font-weight:bold;letter-spacing:0.5px;">Log In to Dashboard</center>
                        </v:roundrect>
                        <![endif]-->
                        <!--[if !mso]><!-->
                        <a href="{{LOGIN_LINK}}" style="background-color:#FFFFFF; border:1px solid #B3A17D; color:#7A6A3F; display:inline-block; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; letter-spacing:0.5px; line-height:40px; text-align:center; text-decoration:none; width:200px; border-radius:7px;">Log In to Dashboard</a>
                        <!--<![endif]-->
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Step 3 -->
              <tr>
                <td class="bcs-pad" style="padding:0 40px 6px 40px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td valign="top" style="width:42px;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                          <td bgcolor="#B3A17D" align="center" style="width:30px; height:30px; background-color:#B3A17D; border-radius:15px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; font-weight:700; color:#0E1318; line-height:30px; text-align:center;">3</td>
                        </tr></table>
                      </td>
                      <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                        <p class="ink" style="margin:0 0 3px 0; font-size:16px; font-weight:600; color:#1C2128; line-height:1.4;">Join your Telegram channels</p>
                        <p class="ink-mid" style="margin:0; font-size:14px; color:#5A5F66; line-height:1.6;">{{STEP3_TEXT}}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- What to expect -->
              <tr>
                <td class="bcs-pad" style="padding:30px 36px 0 36px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FAF6EC" class="cream" style="background-color:#FAF6EC; border:1px solid #ECE1C9; border-radius:12px;">
                    <tr>
                      <td style="padding:18px 22px 4px 22px;">
                        <p style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; font-weight:700; color:#9C8A5F; letter-spacing:2px; text-transform:uppercase;">What to Expect</p>
                      </td>
                    </tr>
                    <tr>
                      <td class="ink-mid" style="padding:8px 22px 20px 22px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; color:#43484F; line-height:1.9;">
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; 2 to 4 algorithmic signals delivered daily via Telegram<br />
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; Each signal includes entry price, stop loss, and take profit levels<br />
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; The Algo generates signals during market hours, 9:30 AM to 4:00 PM ET<br />
                        <span style="color:#B3A17D;">&#9670;</span>&nbsp; Real-time alerts so you never miss a move
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Receipt (money only) -->
              <tr>
                <td class="bcs-pad" style="padding:18px 36px 0 36px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E6DDC9; border-radius:12px;">
                    <tr>
                      <td style="padding:18px 22px 0 22px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; font-weight:700; color:#9C8A5F; letter-spacing:2px; text-transform:uppercase;">Receipt</td>
                            <td align="right" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; color:#8A8579; letter-spacing:1px;">{{ORDER_DATE}}</td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:6px 22px 14px 22px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td class="ink-soft" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; color:#8A8579; padding:9px 0; vertical-align:top;">Plan</td>
                            <td class="ink" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; color:#1C2128; padding:9px 0; text-align:right; vertical-align:top; font-weight:600;">{{PLAN_NAME}}</td>
                          </tr>
                          <tr><td colspan="2" bgcolor="#F0E9DA" style="border-bottom:1px solid #F0E9DA; font-size:1px; line-height:1px;">&nbsp;</td></tr>
                          <tr>
                            <td class="ink-soft" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; color:#8A8579; padding:9px 0; vertical-align:top;">Billing</td>
                            <td class="ink" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; color:#1C2128; padding:9px 0; text-align:right; vertical-align:top;">Annual <span style="color:#8A8579; font-size:12px;">renews unless canceled</span></td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td bgcolor="#0E1318" class="band" style="background-color:#0E1318; padding:14px 22px; border-bottom-left-radius:12px; border-bottom-right-radius:12px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#C7B488; letter-spacing:1px; text-transform:uppercase;">Total Paid</td>
                            <td align="right" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:18px; color:#FFFFFF; font-weight:700;">{{TOTAL_PAID_HTML}}</td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Support -->
              <tr>
                <td class="bcs-pad" align="center" style="padding:30px 44px 36px 44px;">
                  <p class="ink" style="margin:0 0 4px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:16px; color:#1C2128; font-weight:600;">Questions? We&rsquo;re one reply away.</p>
                  <a href="mailto:support@bluechipsignals.online" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:14px; color:#9C8A5F; text-decoration:underline;">support@bluechipsignals.online</a>
                </td>
              </tr>

            </table>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td align="center" style="padding:22px 24px 8px 24px;">
            <p style="margin:0 0 4px 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; color:#7A7263;">Blue Chip Signals</p>
            <a href="https://bluechipsignals.online" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; color:#9C8A5F; text-decoration:none;">bluechipsignals.online</a>
            <p style="margin:14px 0 0 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; color:#9A927E; line-height:1.6;">
              This email confirms your purchase. Trading involves risk. Past performance does not guarantee future results.
            </p>
            <p style="margin:10px 0 0 0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:11px; color:#9A927E; line-height:1.6;">
              Stripe will continue sending its separate payment receipt email.
            </p>
          </td>
        </tr>

      </table>

    </td>
  </tr>
</table>
</body>
</html>
`;
