import java.io.File;
import java.security.KeyStore;
import java.security.PublicKey;
import java.security.cert.Certificate;
import java.util.Base64;

/** 打印 keystore 里某个别名证书的「公钥」Base64 串（部分平台要求填这个，长度几百字符）。
 *  用法: java PubKey.java <keystore路径> <storepass> <alias>
 */
public class PubKey {
    public static void main(String[] a) throws Exception {
        KeyStore ks = KeyStore.getInstance(new File(a[0]), a[1].toCharArray());
        Certificate c = ks.getCertificate(a[2]);
        PublicKey pk = c.getPublicKey();
        String b64 = Base64.getEncoder().encodeToString(pk.getEncoded());
        System.out.println("算法: " + pk.getAlgorithm());
        System.out.println("Base64 长度: " + b64.length());
        System.out.println(b64);
    }
}
