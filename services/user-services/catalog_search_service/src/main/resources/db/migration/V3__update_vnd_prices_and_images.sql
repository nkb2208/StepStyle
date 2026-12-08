-- Convert seeded USD prices to VND and replace placeholder images.stepstyle.com URLs
-- Safe for both fresh and existing databases (only updates seeded rows still in USD / placeholder URLs).

UPDATE products
SET base_price = CASE id
    WHEN 1 THEN 3250000.00
    WHEN 2 THEN 2890000.00
    WHEN 3 THEN 4990000.00
    WHEN 4 THEN 4750000.00
    WHEN 5 THEN 2590000.00
    WHEN 6 THEN 3990000.00
    WHEN 7 THEN 3890000.00
    WHEN 8 THEN 1890000.00
    WHEN 9 THEN 3150000.00
    ELSE base_price
END
WHERE id BETWEEN 1 AND 9 AND base_price < 10000;

UPDATE products
SET thumbnail_url = CASE id
    WHEN 1 THEN 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&fit=crop&auto=format'
    WHEN 2 THEN 'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?w=800&fit=crop&auto=format'
    WHEN 3 THEN 'https://images.unsplash.com/photo-1579338559194-a162d19bf842?w=800&fit=crop&auto=format'
    WHEN 4 THEN 'https://images.unsplash.com/photo-1556906781-9a412961c28c?w=800&fit=crop&auto=format'
    WHEN 5 THEN 'https://images.unsplash.com/photo-1587563871167-1ee9c731aefb?w=800&fit=crop&auto=format'
    WHEN 6 THEN 'https://images.unsplash.com/photo-1551107696-a4b0c5a0d9a2?w=800&fit=crop&auto=format'
    WHEN 7 THEN 'https://images.unsplash.com/photo-1608231387042-66d1773070a5?w=800&fit=crop&auto=format'
    WHEN 8 THEN 'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?w=800&fit=crop&auto=format'
    WHEN 9 THEN 'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=800&fit=crop&auto=format'
    ELSE thumbnail_url
END
WHERE id BETWEEN 1 AND 9 AND thumbnail_url LIKE 'https://images.stepstyle.com/%';

UPDATE product_variants
SET price_override = CASE sku
    WHEN 'NK-LB21-PUR-42' THEN 5190000.00
    WHEN 'NK-LB21-PUR-43' THEN 5190000.00
    WHEN 'NK-LB21-GLD-44' THEN 5390000.00
    WHEN 'AD-HD7-SLV-44' THEN 4190000.00
    WHEN 'PM-MB03-GRN-42' THEN 3390000.00
    WHEN 'PM-MB03-GRN-43' THEN 3390000.00
    WHEN 'PM-MB03-BLU-42' THEN 3390000.00
    ELSE price_override
END
WHERE price_override IS NOT NULL AND price_override < 10000;
