#!/usr/bin/env python3
"""上传完成后，把这次构建挂进内部测试组。

为什么非要有这一步：
构建上传成功只代表"苹果收到了"。此时 buildBetaDetail.internalBuildState 是
READY_FOR_BETA_TESTING —— 意思是"准备好了，但没有任何测试组能用它"。
TestFlight 客户端是按组拉列表的，没挂组就什么都看不到（会误以为是版本号没改）。
必须显式 POST 到 /v1/builds/{id}/relationships/betaGroups，状态才变成
IN_BETA_TESTING，手机上才会出现这一版。

用法：
  python ci/attach_build.py --build 12 [--bundle com.99hpwo.tianya]
环境变量：
  ASC_KEY_ID / ASC_ISSUER_ID / ASC_KEY_PATH（AuthKey_xxx.p8 的路径）
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

import jwt
from cryptography.hazmat.primitives import serialization

API = "https://api.appstoreconnect.apple.com"


def make_token():
    with open(os.environ["ASC_KEY_PATH"], "rb") as f:
        key = serialization.load_pem_private_key(f.read(), password=None)
    now = int(time.time())
    return jwt.encode(
        {
            "iss": os.environ["ASC_ISSUER_ID"],
            "iat": now,
            "exp": now + 900,
            "aud": "appstoreconnect-v1",
        },
        key,
        algorithm="ES256",
        headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"},
    )


_token = None
_token_at = 0


def call(path, method="GET", body=None, retries=3):
    global _token, _token_at
    if _token is None or time.time() - _token_at > 600:
        _token = make_token()
        _token_at = time.time()

    data = json.dumps(body).encode() if body is not None else None
    last = None
    for _ in range(retries):
        req = urllib.request.Request(
            API + path,
            data=data,
            method=method,
            headers={
                "Authorization": "Bearer " + _token,
                "Accept": "application/json",
                "Content-Type": "application/json",
                "User-Agent": "yuanqi-ci",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read()
                return r.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", "replace")
            if e.code in (429, 500, 502, 503, 504):
                last = "HTTP %s %s" % (e.code, raw[:200])
                time.sleep(4)
                continue
            print("HTTP %s %s %s" % (e.code, method, path), file=sys.stderr)
            try:
                for x in json.loads(raw).get("errors", []):
                    print("   ", x.get("code"), "|", x.get("detail"), file=sys.stderr)
            except Exception:
                print("   ", raw[:400], file=sys.stderr)
            return e.code, None
        except Exception as e:  # 网络抖动
            last = repr(e)
            time.sleep(4)
    print("重试仍失败：", last, file=sys.stderr)
    return 0, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--build", required=True, help="CFBundleVersion，即 CI 的 run_number")
    ap.add_argument("--bundle", default="com.jianwu.yuanqi")
    ap.add_argument("--wait", type=int, default=900, help="最多等多久（秒）让它处理完")
    a = ap.parse_args()

    st, d = call("/v1/apps?filter[bundleId]=" + a.bundle)
    if not d or not d.get("data"):
        print("没找到 App", a.bundle)
        return 1
    app = d["data"][0]["id"]
    print("App:", app, d["data"][0]["attributes"]["name"])

    st, d = call("/v1/betaGroups?filter[app]=" + app)
    groups = [g for g in (d or {}).get("data", []) if g["attributes"].get("isInternalGroup")]
    if not groups:
        print("没有内部测试组，跳过")
        return 0
    gid = groups[0]["id"]
    print("内部组:", groups[0]["attributes"]["name"], gid)

    # 等苹果处理完：刚上传时 builds 接口里可能还查不到这条
    deadline = time.time() + a.wait
    build = None
    while time.time() < deadline:
        st, d = call(
            "/v1/builds?filter[app]=%s&filter[version]=%s&limit=5" % (app, a.build)
        )
        items = [x for x in (d or {}).get("data", [])]
        if items:
            build = items[0]
            state = build["attributes"].get("processingState")
            print("找到 build %s，处理状态 %s" % (a.build, state))
            if state == "VALID":
                break
            if state in ("FAILED", "INVALID"):
                print("构建处理失败，不挂组")
                return 1
        else:
            print("还没出现在列表里，20 秒后再看…")
        time.sleep(20)

    if not build:
        print("等超时，构建还没被苹果处理完")
        return 1

    # 苹果偶尔会自动把 build 放进内部测试；这时候再 POST 挂组会回 422。
    # 先看一眼状态，已经在测就别重复挂了。
    st, early = call("/v1/builds/%s/buildBetaDetail" % build["id"])
    early_state = (early or {}).get("data", {}).get("attributes", {}).get("internalBuildState")
    print("当前 internalBuildState =", early_state)
    if early_state == "IN_BETA_TESTING":
        print("这个 build 已经在内部测试中，不用再挂")
        return 0

    st, _ = call(
        "/v1/builds/%s/relationships/betaGroups" % build["id"],
        "POST",
        {"data": [{"type": "betaGroups", "id": gid}]},
    )
    if st not in (200, 204):
        # 苹果偶尔会对正向接口回 422（"Cannot add internal group to a build"），
        # 同一件事反过来从组那侧挂有时能过。两个接口官方都支持。
        print("正向挂组 HTTP %s，改试反向接口" % st)
        st, _ = call(
            "/v1/betaGroups/%s/relationships/builds" % gid,
            "POST",
            {"data": [{"type": "builds", "id": build["id"]}]},
        )
    if st not in (200, 204):
        print("挂组失败，HTTP", st)
        return 1

    st, detail = call("/v1/builds/%s/buildBetaDetail" % build["id"])
    state = (detail or {}).get("data", {}).get("attributes", {}).get("internalBuildState")
    print("已挂到组，internalBuildState =", state)
    return 0 if state == "IN_BETA_TESTING" else 1


if __name__ == "__main__":
    sys.exit(main())
