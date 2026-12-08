package com.stepstyle.catalog.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stepstyle.catalog.exception.ForbiddenException;
import com.stepstyle.catalog.exception.UnauthorizedException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class SecurityUtils {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private static final HttpClient HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();
    private static final Map<String, PublicKey> KEY_CACHE = new ConcurrentHashMap<>();

    private static volatile String jwksUrl = "http://auth:4000/.well-known/jwks.json";
    private static volatile String jwtIssuer = "auth.yourdomain.com";
    private static volatile String jwtAudience = "api.yourdomain.com";

    public SecurityUtils(
            @Value("${app.security.jwks-url:http://auth:4000/.well-known/jwks.json}") String jwksUrl,
            @Value("${app.security.jwt-issuer:auth.yourdomain.com}") String jwtIssuer,
            @Value("${app.security.jwt-audience:api.yourdomain.com}") String jwtAudience) {
        SecurityUtils.jwksUrl = jwksUrl;
        SecurityUtils.jwtIssuer = jwtIssuer;
        SecurityUtils.jwtAudience = jwtAudience;
    }

    public static void verifySellerOrAdmin(String userRole) {
        if (userRole == null || userRole.isBlank()) {
            throw new ForbiddenException("Access denied: Authorization Bearer token or X-User-Role header is required");
        }
        String normalized = userRole.toUpperCase();
        if (!normalized.contains("SELLER") && !normalized.contains("ADMIN")) {
            throw new ForbiddenException("Access denied: Operation requires SELLER or ADMIN role. Provided: " + userRole);
        }
    }

    public static void verifySellerOrAdmin(String authorizationHeader, String userRoleHeader) {
        if (authorizationHeader != null && !authorizationHeader.isBlank()) {
            String role = extractAndVerifyRoleFromBearer(authorizationHeader);
            verifySellerOrAdmin(role);
            return;
        }
        verifySellerOrAdmin(userRoleHeader);
    }

    public static boolean isSellerOrAdmin(String authorizationHeader, String userRoleHeader) {
        try {
            verifySellerOrAdmin(authorizationHeader, userRoleHeader);
            return true;
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private static String extractAndVerifyRoleFromBearer(String authorizationHeader) {
        if (!authorizationHeader.regionMatches(true, 0, "Bearer ", 0, 7)) {
            throw new UnauthorizedException("Invalid Authorization header format. Expected 'Bearer <token>'");
        }
        String token = authorizationHeader.substring(7).trim();
        if (token.isEmpty()) {
            throw new UnauthorizedException("Bearer token is empty");
        }

        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            throw new UnauthorizedException("Malformed JWT token");
        }

        try {
            Base64.Decoder urlDecoder = Base64.getUrlDecoder();
            JsonNode header = OBJECT_MAPPER.readTree(urlDecoder.decode(parts[0]));
            JsonNode payload = OBJECT_MAPPER.readTree(urlDecoder.decode(parts[1]));
            byte[] signatureBytes = urlDecoder.decode(parts[2]);

            String alg = header.path("alg").asText("");
            if (!"RS256".equalsIgnoreCase(alg)) {
                throw new UnauthorizedException("Unsupported JWT algorithm: " + alg);
            }

            String kid = header.path("kid").asText("");
            PublicKey publicKey = resolvePublicKey(kid);

            Signature verifier = Signature.getInstance("SHA256withRSA");
            verifier.initVerify(publicKey);
            verifier.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.UTF_8));
            if (!verifier.verify(signatureBytes)) {
                // Key might have rotated; refresh JWKS once and retry
                refreshJwksCache();
                PublicKey refreshedKey = resolvePublicKeyFromCache(kid);
                if (refreshedKey == null) {
                    throw new UnauthorizedException("Invalid JWT signature");
                }
                Signature retryVerifier = Signature.getInstance("SHA256withRSA");
                retryVerifier.initVerify(refreshedKey);
                retryVerifier.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.UTF_8));
                if (!retryVerifier.verify(signatureBytes)) {
                    throw new UnauthorizedException("Invalid JWT signature");
                }
            }

            long nowEpoch = Instant.now().getEpochSecond();
            long exp = payload.path("exp").asLong(0L);
            if (exp <= 0L || nowEpoch - 5 > exp) {
                throw new UnauthorizedException("JWT token has expired");
            }

            if (jwtIssuer != null && !jwtIssuer.isBlank()) {
                String iss = payload.path("iss").asText("");
                if (!jwtIssuer.equals(iss)) {
                    throw new UnauthorizedException("Invalid JWT issuer");
                }
            }

            if (jwtAudience != null && !jwtAudience.isBlank() && !matchesAudience(payload.get("aud"), jwtAudience)) {
                throw new UnauthorizedException("Invalid JWT audience");
            }

            String role = payload.path("role").asText("");
            if (role.isBlank()) {
                throw new ForbiddenException("Access denied: JWT token does not contain a role claim");
            }
            return role;
        } catch (UnauthorizedException | ForbiddenException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new UnauthorizedException("Failed to verify JWT token: " + ex.getMessage());
        }
    }

    private static boolean matchesAudience(JsonNode audNode, String expectedAudience) {
        if (audNode == null || audNode.isNull()) {
            return false;
        }
        if (audNode.isTextual()) {
            return expectedAudience.equals(audNode.asText());
        }
        if (audNode.isArray()) {
            for (JsonNode item : audNode) {
                if (expectedAudience.equals(item.asText())) {
                    return true;
                }
            }
        }
        return false;
    }

    private static PublicKey resolvePublicKey(String kid) throws Exception {
        PublicKey key = resolvePublicKeyFromCache(kid);
        if (key == null) {
            refreshJwksCache();
            key = resolvePublicKeyFromCache(kid);
        }
        if (key == null) {
            throw new UnauthorizedException("No matching JWK found for token kid: " + kid);
        }
        return key;
    }

    private static PublicKey resolvePublicKeyFromCache(String kid) {
        if (kid != null && !kid.isBlank()) {
            return KEY_CACHE.get(kid);
        }
        return KEY_CACHE.values().stream().findFirst().orElse(null);
    }

    private static synchronized void refreshJwksCache() throws Exception {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(jwksUrl))
                .timeout(Duration.ofSeconds(3))
                .GET()
                .build();

        HttpResponse<String> response = HTTP_CLIENT.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new UnauthorizedException("Failed to fetch JWKS from auth service (HTTP " + response.statusCode() + ")");
        }

        JsonNode root = OBJECT_MAPPER.readTree(response.body());
        JsonNode keysNode = root.path("keys");
        if (!keysNode.isArray() || keysNode.isEmpty()) {
            throw new UnauthorizedException("JWKS endpoint returned no keys");
        }

        Base64.Decoder urlDecoder = Base64.getUrlDecoder();
        KeyFactory keyFactory = KeyFactory.getInstance("RSA");

        Map<String, PublicKey> refreshed = new ConcurrentHashMap<>();
        for (JsonNode jwk : keysNode) {
            if (!"RSA".equalsIgnoreCase(jwk.path("kty").asText())) {
                continue;
            }
            String nStr = jwk.path("n").asText("");
            String eStr = jwk.path("e").asText("");
            if (nStr.isBlank() || eStr.isBlank()) {
                continue;
            }
            BigInteger modulus = new BigInteger(1, urlDecoder.decode(nStr));
            BigInteger exponent = new BigInteger(1, urlDecoder.decode(eStr));
            PublicKey pub = keyFactory.generatePublic(new RSAPublicKeySpec(modulus, exponent));
            String keyId = jwk.path("kid").asText("default");
            refreshed.put(keyId, pub);
        }

        if (refreshed.isEmpty()) {
            throw new UnauthorizedException("No usable RSA keys found in JWKS");
        }
        KEY_CACHE.clear();
        KEY_CACHE.putAll(refreshed);
    }
}
