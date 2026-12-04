-- EasyShop AI: Idempotent Marketplace & Agency Storefront Seed Data
DO $$
DECLARE
  v_seller_id UUID;
  v_customer_id UUID;
  v_store_atelier UUID := '11111111-1111-4111-8111-111111111101';
  v_store_sonic   UUID := '11111111-1111-4111-8111-111111111102';
  v_store_nordic  UUID := '11111111-1111-4111-8111-111111111103';
  v_store_craft   UUID := '11111111-1111-4111-8111-111111111104';

  v_prod_coat     UUID := '22222222-2222-4222-8222-222222222101';
  v_prod_sneaker  UUID := '22222222-2222-4222-8222-222222222102';
  v_prod_bag      UUID := '22222222-2222-4222-8222-222222222103';
  v_prod_phones   UUID := '22222222-2222-4222-8222-222222222201';
  v_prod_dac      UUID := '22222222-2222-4222-8222-222222222202';
  v_prod_lamp     UUID := '22222222-2222-4222-8222-222222222301';
  v_prod_mug      UUID := '22222222-2222-4222-8222-222222222302';
  v_prod_kit      UUID := '22222222-2222-4222-8222-222222222401';
  v_prod_consult  UUID := '22222222-2222-4222-8222-222222222402';
BEGIN
  SELECT id INTO v_seller_id FROM public.profiles ORDER BY created_at ASC LIMIT 1;
  SELECT id INTO v_customer_id FROM public.profiles WHERE id <> v_seller_id ORDER BY created_at ASC LIMIT 1;
  IF v_seller_id IS NULL THEN
    RETURN;
  END IF;
  IF v_customer_id IS NULL THEN
    v_customer_id := v_seller_id;
  END IF;

  UPDATE public.profiles SET role = 'seller', full_name = COALESCE(NULLIF(full_name, ''), 'Atelier Demo Merchant')
  WHERE id = v_seller_id AND role = 'customer';

  -- Stores
  INSERT INTO public.stores (id, owner_id, slug, name, tagline, description, category_id, subcategory_id, logo_url, cover_url, status, is_featured, sales_count)
  VALUES
    (v_store_atelier, v_seller_id, 'atelier-kuro', 'Atelier Kuro', 'Architectural apparel & sculpted essentials',
     'Contemporary menswear and womenswear engineered from organic Japanese cotton, merino wool, and tailored silhouettes.',
     'fashion-apparel', 'clothing-store',
     'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?auto=format&fit=crop&w=400&q=80',
     'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1600&q=80',
     'active', true, 142),
    (v_store_sonic, v_seller_id, 'soniclabs-audio', 'SonicLabs Audio', 'Studio acoustics & precision listening gear',
     'Audiophile wireless headphones, studio monitors, and acoustic accessories tuned for clarity.',
     'electronics-tech', 'audio-cameras-gadgets',
     'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=400&q=80',
     'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1600&q=80',
     'active', true, 218),
    (v_store_nordic, v_seller_id, 'nordic-hearth', 'Nordic Hearth', 'Warm sculptural lighting & stoneware',
     'Hand-glazed ceramic tableware, brass task lamps, and calm Scandinavian home objects.',
     'home-living', 'home-decor-lighting',
     'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=400&q=80',
     'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1600&q=80',
     'active', true, 96),
    (v_store_craft, v_seller_id, 'pixelcraft-studio', 'PixelCraft Studio', 'Design systems, UI kits & 1-on-1 product sprints',
     'Production Figma/React UI kits, digital courses, and bookable brand strategy sessions for founders.',
     'digital-products-b2b', 'digital-downloads-courses-software',
     'https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=400&q=80',
     'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1600&q=80',
     'active', true, 174)
  ON CONFLICT (id) DO NOTHING;

  -- Shipping Profiles
  INSERT INTO public.shipping_profiles (store_id, name, region, flat_rate_cents, free_shipping_threshold_cents, local_pickup_enabled, estimated_days, tax_rate_bps)
  SELECT id, 'Standard Express', 'GLOBAL', 800, 10000, true, '2-4 business days', 500
  FROM public.stores
  WHERE id IN (v_store_atelier, v_store_sonic, v_store_nordic, v_store_craft)
  AND NOT EXISTS (SELECT 1 FROM public.shipping_profiles sp WHERE sp.store_id = stores.id);

  -- Discounts
  INSERT INTO public.discounts (store_id, code, description, type, value, min_order_cents, is_active)
  VALUES
    (v_store_atelier, 'ATELIER15', '15% off orders over $80', 'percentage', 15, 8000, true),
    (v_store_sonic, 'SOUND10', '$10 off audio gear', 'fixed', 1000, 4000, true),
    (v_store_nordic, 'HEARTH20', '20% off home lighting', 'percentage', 20, 5000, true),
    (v_store_craft, 'LAUNCH25', '25% off digital kits', 'percentage', 25, 2000, true)
  ON CONFLICT (store_id, code) DO NOTHING;

  -- Store AI Configs
  INSERT INTO public.store_ai_configs (store_id, enabled, persona_name, tone, system_rules)
  VALUES
    (v_store_atelier, true, 'Kuro Stylist', 'editorial_warm', 'Recommend tailored garments, check stock, and offer sizing guidance.'),
    (v_store_sonic, true, 'Sonic Specialist', 'technical_concise', 'Help shoppers compare drivers, impedance, battery life, and stock.'),
    (v_store_nordic, true, 'Hearth Curator', 'calm_attentive', 'Guide shoppers on materials, dimensions, and room styling.'),
    (v_store_craft, true, 'Studio Producer', 'helpful_direct', 'Explain license tiers, instant digital downloads, and bookable sprint slots.')
  ON CONFLICT (store_id) DO NOTHING;

  -- Products (Physical, Digital, Service, Wholesale Tiers)
  INSERT INTO public.products (
    id, store_id, slug, title, subtitle, description, brand, fulfillment_type,
    category_id, subcategory_id, price_cents, compare_at_price_cents, stock_qty,
    wholesale_tiers, digital_file_url, service_duration_mins, service_slots,
    images, specs, tags, status, is_featured, sales_count
  ) VALUES
    (
      v_prod_coat, v_store_atelier, 'structured-wool-overcoat', 'Structured Merino Wool Overcoat',
      'Double-faced Italian wool blend in Obsidian',
      'Tailored drop-shoulder overcoat crafted from heavyweight 680gsm merino wool with horn buttons and concealed welt pockets.',
      'Atelier Kuro', 'physical', 'fashion-apparel', 'clothing-store',
      24500, 29500, 34, '[{"minQty":5,"unitPriceCents":21000},{"minQty":15,"unitPriceCents":18500}]'::jsonb,
      NULL, NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1200&q=80","https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Material":"100% Virgin Merino Wool","Weight":"680 gsm","Fit":"Relaxed Tailored"}'::jsonb,
      ARRAY['coat','wool','outerwear','minimal'], 'active', true, 68
    ),
    (
      v_prod_sneaker, v_store_atelier, 'crimson-runner-leather-sneaker', 'Crimson Suede Runner Sneaker',
      'Hand-stitched Vibram sole architectural trainer',
      'Supple Italian suede upper in deep crimson red paired with an ultra-light Vibram cushioned outsole.',
      'Atelier Kuro', 'physical', 'fashion-apparel', 'footwear-store',
      16500, 19500, 52, '[]'::jsonb, NULL, NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1200&q=80","https://images.unsplash.com/photo-1608231387042-66d1773070a5?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Upper":"Full-grain Suede","Outsole":"Vibram EVA","Color":"Crimson Red"}'::jsonb,
      ARRAY['sneaker','red','shoes','footwear'], 'active', true, 124
    ),
    (
      v_prod_bag, v_store_atelier, 'matte-leather-weekender-tote', 'Matte Leather Weekender Tote',
      'Full-grain vegetable-tanned carryall',
      'Structured everyday and overnight tote featuring a padded 16-inch laptop sleeve and solid brass hardware.',
      'Atelier Kuro', 'physical', 'fashion-apparel', 'bags-luggage',
      18900, NULL, 22, '[]'::jsonb, NULL, NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Material":"Vegetable-tanned Leather","Laptop Sleeve":"Up to 16 inch"}'::jsonb,
      ARRAY['bag','leather','tote'], 'active', false, 41
    ),
    (
      v_prod_phones, v_store_sonic, 'anc-studio-wireless-headphones', 'SonicPro ANC Wireless Headphones',
      '45-hour battery, hybrid active noise cancellation',
      'Custom 40mm beryllium drivers with lossless USB-C audio, spatial stage tuning, and memory-foam lambskin earcups.',
      'SonicLabs', 'physical', 'electronics-tech', 'audio-cameras-gadgets',
      4800, 6900, 85, '[{"minQty":10,"unitPriceCents":4200}]'::jsonb, NULL, NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=80","https://images.unsplash.com/photo-1484704849700-f032a568e944?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Driver":"40mm Beryllium","Battery":"45 Hours","ANC":"Hybrid -42dB","Weight":"248g"}'::jsonb,
      ARRAY['headphones','audio','wireless','anc','under-50'], 'active', true, 189
    ),
    (
      v_prod_dac, v_store_sonic, 'desktop-hi-res-usb-dac', 'Pulse DAC & Headphone Amp',
      '32-bit/384kHz balanced desktop converter',
      'CNC-machined anodized aluminum chassis housing dual ESS Sabre DAC chips for ultra-low distortion studio monitoring.',
      'SonicLabs', 'physical', 'electronics-tech', 'audio-cameras-gadgets',
      12900, 14900, 40, '[]'::jsonb, NULL, NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Resolution":"32-bit / 384kHz","Outputs":"4.4mm Balanced + 6.35mm"}'::jsonb,
      ARRAY['dac','amp','studio','audio'], 'active', false, 53
    ),
    (
      v_prod_lamp, v_store_nordic, 'sculpted-brass-table-lamp', 'Oslo Brushed Brass Table Lamp',
      'Warm 2700K dimmable architectural dome lamp',
      'Spun solid brass shade casting diffused indirect illumination across desks, nightstands, and reading corners.',
      'Nordic Hearth', 'physical', 'home-living', 'home-decor-lighting',
      13500, 16000, 29, '[{"minQty":6,"unitPriceCents":11500}]'::jsonb, NULL, NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Material":"Brushed Brass","Bulb":"Integrated 2700K LED","Height":"38 cm"}'::jsonb,
      ARRAY['lamp','lighting','brass','decor'], 'active', true, 64
    ),
    (
      v_prod_mug, v_store_nordic, 'hand-thrown-ceramic-pour-over-set', 'Kyoto Stoneware Pour-Over Set',
      'Matte speckled stoneware carafe and dripper',
      'Kiln-fired ceramic coffee dripper and matching 500ml server crafted in small batches.',
      'Nordic Hearth', 'physical', 'home-living', 'kitchen-dining',
      5400, NULL, 60, '[]'::jsonb, NULL, NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Capacity":"500 ml","Material":"Stoneware Ceramic","Care":"Dishwasher Safe"}'::jsonb,
      ARRAY['ceramic','coffee','kitchen','stoneware'], 'active', false, 77
    ),
    (
      v_prod_kit, v_store_craft, 'agency-commerce-design-system', 'Agency Commerce UI Kit & React System',
      'Instant digital download — 240+ Figma & Tailwind components',
      'Production-ready storefront templates, design tokens, and responsive React components for modern brands.',
      'PixelCraft', 'digital', 'digital-products-b2b', 'digital-downloads-courses-software',
      4900, 7900, 999, '[{"minQty":5,"unitPriceCents":3900}]'::jsonb,
      'https://svalsqonflrvtmvrnafa.supabase.co/storage/v1/object/public/product-media/demo-ui-kit-readme.txt',
      NULL, '[]'::jsonb,
      '["https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Format":"Figma + TypeScript React","License":"Commercial Multi-Project"}'::jsonb,
      ARRAY['digital','ui-kit','figma','react'], 'active', true, 145
    ),
    (
      v_prod_consult, v_store_craft, 'brand-storefront-architecture-sprint', '1-on-1 Brand & Storefront Architecture Session',
      '60-minute live bookable design & conversion audit',
      'Book a dedicated 60-minute video session with our lead product designer to audit your storefront UX and conversion funnel.',
      'PixelCraft', 'service', 'services-bookings-events', 'consulting-agency-services',
      9500, NULL, 100, '[]'::jsonb, NULL, 60,
      '[{"date":"2026-12-08","startTime":"10:00","endTime":"11:00","available":true},{"date":"2026-12-08","startTime":"14:00","endTime":"15:00","available":true},{"date":"2026-12-09","startTime":"11:00","endTime":"12:00","available":true}]'::jsonb,
      '["https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=1200&q=80"]'::jsonb,
      '{"Duration":"60 Minutes","Delivery":"Live Video Call + PDF Action Plan"}'::jsonb,
      ARRAY['service','consulting','booking','audit'], 'active', true, 32
    )
  ON CONFLICT (id) DO NOTHING;

  -- Variants for key products
  INSERT INTO public.product_variants (product_id, title, sku, price_cents, stock_qty, options, is_default)
  SELECT v_prod_coat, 'Obsidian / M', 'KURO-COAT-M', 24500, 18, '{"Color":"Obsidian","Size":"M"}'::jsonb, true
  WHERE NOT EXISTS (SELECT 1 FROM public.product_variants WHERE sku = 'KURO-COAT-M');

  INSERT INTO public.product_variants (product_id, title, sku, price_cents, stock_qty, options, is_default)
  SELECT v_prod_coat, 'Obsidian / L', 'KURO-COAT-L', 24500, 16, '{"Color":"Obsidian","Size":"L"}'::jsonb, false
  WHERE NOT EXISTS (SELECT 1 FROM public.product_variants WHERE sku = 'KURO-COAT-L');

  INSERT INTO public.product_variants (product_id, title, sku, price_cents, stock_qty, options, is_default)
  SELECT v_prod_sneaker, 'Crimson / US 9', 'KURO-RUN-9', 16500, 26, '{"Color":"Crimson","Size":"US 9"}'::jsonb, true
  WHERE NOT EXISTS (SELECT 1 FROM public.product_variants WHERE sku = 'KURO-RUN-9');

  INSERT INTO public.product_variants (product_id, title, sku, price_cents, stock_qty, options, is_default)
  SELECT v_prod_phones, 'Matte Black', 'SONIC-ANC-BLK', 4800, 50, '{"Color":"Matte Black"}'::jsonb, true
  WHERE NOT EXISTS (SELECT 1 FROM public.product_variants WHERE sku = 'SONIC-ANC-BLK');

  INSERT INTO public.product_variants (product_id, title, sku, price_cents, stock_qty, options, is_default)
  SELECT v_prod_phones, 'Silver Mist', 'SONIC-ANC-SLV', 4800, 35, '{"Color":"Silver Mist"}'::jsonb, false
  WHERE NOT EXISTS (SELECT 1 FROM public.product_variants WHERE sku = 'SONIC-ANC-SLV');

  -- Store Websites (Published ASTs)
  INSERT INTO public.store_websites (store_id, template_id, draft_ast, published_ast, published_at)
  SELECT
    s.id,
    CASE s.slug
      WHEN 'atelier-kuro' THEN 'fashion-editorial-noir'
      WHEN 'soniclabs-audio' THEN 'tech-precision-slate'
      WHEN 'nordic-hearth' THEN 'home-warm-linen'
      ELSE 'digital-studio-grid'
    END,
    jsonb_build_object(
      'version', 1,
      'templateId', CASE s.slug WHEN 'atelier-kuro' THEN 'fashion-editorial-noir' WHEN 'soniclabs-audio' THEN 'tech-precision-slate' WHEN 'nordic-hearth' THEN 'home-warm-linen' ELSE 'digital-studio-grid' END,
      'theme', jsonb_build_object(
        'palette', jsonb_build_object('primary', '#111827', 'secondary', '#1F2937', 'accent', '#B45309', 'background', '#FAF9F6', 'surface', '#FFFFFF', 'text', '#111827', 'muted', '#6B7280'),
        'typography', jsonb_build_object('displayFont', 'Plus Jakarta Sans', 'bodyFont', 'Inter'),
        'radius', 'md',
        'spacing', 'comfortable',
        'animationPreset', 'editorial'
      ),
      'header', jsonb_build_object(
        'logoText', s.name,
        'navItems', jsonb_build_array(
          jsonb_build_object('id','n1','label','Home','href','#home'),
          jsonb_build_object('id','n2','label','Catalog','href','#featured-products'),
          jsonb_build_object('id','n3','label','About','href','#about'),
          jsonb_build_object('id','n4','label','Contact','href','#contact')
        ),
        'showSearch', true,
        'showCart', true,
        'showChat', true,
        'sticky', true,
        'variant', 'minimal'
      ),
      'footer', jsonb_build_object(
        'columns', jsonb_build_array(),
        'copyrightText', '© 2026 ' || s.name || '. Powered by EasyShop AI.',
        'newsletterEnabled', true
      ),
      'pages', jsonb_build_array(
        jsonb_build_object(
          'slug', 'home',
          'title', 'Home',
          'seo', jsonb_build_object('title', s.name, 'description', s.tagline, 'ogImage', s.cover_url),
          'sections', jsonb_build_array(
            jsonb_build_object(
              'id', 'sec-hero',
              'type', 'hero',
              'variant', 'split',
              'visible', true,
              'props', jsonb_build_object(
                'badge', 'Featured Storefront',
                'headline', s.name,
                'subheadline', s.tagline,
                'ctaPrimaryLabel', 'Explore Collection',
                'ctaPrimaryHref', '#featured-products',
                'imageUrl', s.cover_url
              ),
              'style', jsonb_build_object('paddingY', 'xl', 'align', 'left'),
              'animation', jsonb_build_object('entrance', 'slide_up', 'hoverEffect', 'scale', 'durationMs', 550)
            ),
            jsonb_build_object(
              'id', 'sec-featured',
              'type', 'featured_products',
              'variant', 'grid',
              'visible', true,
              'props', jsonb_build_object('title', 'Signature Catalog', 'subtitle', s.description, 'limit', 8, 'showPrice', true, 'showQuickAdd', true),
              'style', jsonb_build_object('paddingY', 'lg', 'align', 'left'),
              'animation', jsonb_build_object('entrance', 'stagger', 'hoverEffect', 'lift', 'durationMs', 450)
            ),
            jsonb_build_object(
              'id', 'sec-lead',
              'type', 'lead_contact_form',
              'variant', 'card',
              'visible', true,
              'props', jsonb_build_object('title', 'Direct Inquiry', 'subtitle', 'Have a question or wholesale request? Message our team directly.', 'submitLabel', 'Send Message', 'fields', jsonb_build_array('name','email','subject','message')),
              'style', jsonb_build_object('paddingY', 'lg', 'align', 'left'),
              'animation', jsonb_build_object('entrance', 'fade', 'hoverEffect', 'none', 'durationMs', 450)
            )
          )
        )
      )
    ),
    jsonb_build_object(
      'version', 1,
      'templateId', CASE s.slug WHEN 'atelier-kuro' THEN 'fashion-editorial-noir' WHEN 'soniclabs-audio' THEN 'tech-precision-slate' WHEN 'nordic-hearth' THEN 'home-warm-linen' ELSE 'digital-studio-grid' END,
      'theme', jsonb_build_object(
        'palette', jsonb_build_object('primary', '#111827', 'secondary', '#1F2937', 'accent', '#B45309', 'background', '#FAF9F6', 'surface', '#FFFFFF', 'text', '#111827', 'muted', '#6B7280'),
        'typography', jsonb_build_object('displayFont', 'Plus Jakarta Sans', 'bodyFont', 'Inter'),
        'radius', 'md',
        'spacing', 'comfortable',
        'animationPreset', 'editorial'
      ),
      'header', jsonb_build_object(
        'logoText', s.name,
        'navItems', jsonb_build_array(
          jsonb_build_object('id','n1','label','Home','href','#home'),
          jsonb_build_object('id','n2','label','Catalog','href','#featured-products'),
          jsonb_build_object('id','n3','label','About','href','#about'),
          jsonb_build_object('id','n4','label','Contact','href','#contact')
        ),
        'showSearch', true,
        'showCart', true,
        'showChat', true,
        'sticky', true,
        'variant', 'minimal'
      ),
      'footer', jsonb_build_object(
        'columns', jsonb_build_array(),
        'copyrightText', '© 2026 ' || s.name || '. Powered by EasyShop AI.',
        'newsletterEnabled', true
      ),
      'pages', jsonb_build_array(
        jsonb_build_object(
          'slug', 'home',
          'title', 'Home',
          'seo', jsonb_build_object('title', s.name, 'description', s.tagline, 'ogImage', s.cover_url),
          'sections', jsonb_build_array(
            jsonb_build_object(
              'id', 'sec-hero',
              'type', 'hero',
              'variant', 'split',
              'visible', true,
              'props', jsonb_build_object(
                'badge', 'Featured Storefront',
                'headline', s.name,
                'subheadline', s.tagline,
                'ctaPrimaryLabel', 'Explore Collection',
                'ctaPrimaryHref', '#featured-products',
                'imageUrl', s.cover_url
              ),
              'style', jsonb_build_object('paddingY', 'xl', 'align', 'left'),
              'animation', jsonb_build_object('entrance', 'slide_up', 'hoverEffect', 'scale', 'durationMs', 550)
            ),
            jsonb_build_object(
              'id', 'sec-featured',
              'type', 'featured_products',
              'variant', 'grid',
              'visible', true,
              'props', jsonb_build_object('title', 'Signature Catalog', 'subtitle', s.description, 'limit', 8, 'showPrice', true, 'showQuickAdd', true),
              'style', jsonb_build_object('paddingY', 'lg', 'align', 'left'),
              'animation', jsonb_build_object('entrance', 'stagger', 'hoverEffect', 'lift', 'durationMs', 450)
            ),
            jsonb_build_object(
              'id', 'sec-lead',
              'type', 'lead_contact_form',
              'variant', 'card',
              'visible', true,
              'props', jsonb_build_object('title', 'Direct Inquiry', 'subtitle', 'Have a question or wholesale request? Message our team directly.', 'submitLabel', 'Send Message', 'fields', jsonb_build_array('name','email','subject','message')),
              'style', jsonb_build_object('paddingY', 'lg', 'align', 'left'),
              'animation', jsonb_build_object('entrance', 'fade', 'hoverEffect', 'none', 'durationMs', 450)
            )
          )
        )
      )
    ),
    timezone('utc', now())
  FROM public.stores s
  WHERE s.id IN (v_store_atelier, v_store_sonic, v_store_nordic, v_store_craft)
  ON CONFLICT (store_id) DO NOTHING;

  -- Sample Reviews & Q&A
  INSERT INTO public.product_reviews (product_id, store_id, user_id, rating, title, body)
  VALUES
    (v_prod_phones, v_store_sonic, v_customer_id, 5, 'Unreal clarity under $50', 'Active noise cancellation punches far above its price point and battery lasts all week.'),
    (v_prod_sneaker, v_store_atelier, v_customer_id, 5, 'Sculpted comfort', 'The crimson suede looks even better in person and the Vibram sole is effortless for long walks.')
  ON CONFLICT (product_id, user_id) DO NOTHING;

  INSERT INTO public.store_reviews (store_id, user_id, rating, title, body)
  VALUES
    (v_store_atelier, v_customer_id, 5, 'Editorial quality packaging & fast dispatch', 'Everything arrived neatly pressed with clear sizing guidance from the Store AI.')
  ON CONFLICT (store_id, user_id) DO NOTHING;

  INSERT INTO public.product_qna (product_id, store_id, user_id, question, answer, answered_by, answered_at)
  SELECT v_prod_phones, v_store_sonic, v_customer_id, 'Does this support wired lossless USB-C audio?', 'Yes! Plugging in via USB-C enables 24-bit lossless playback while charging.', 'store_ai', timezone('utc', now())
  WHERE NOT EXISTS (SELECT 1 FROM public.product_qna WHERE product_id = v_prod_phones);

END $$;
